import csv
import mimetypes
import os
from decimal import Decimal, InvalidOperation

from django import forms
from django.contrib import messages
from django.contrib.auth import get_user_model, login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.views import LoginView
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Count
from django.http import FileResponse, HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.views.decorators.http import require_POST

from quizzes.models import Answer, Attempt, Course, Enrollment, Profile, Question, Quiz


User = get_user_model()
MAX_UPLOAD_BYTES = 8 * 1024 * 1024
ALLOWED_UPLOAD_TYPES = {"image/jpeg", "image/png", "image/webp", "application/pdf"}
ALLOWED_UPLOAD_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}


def is_teacher(user):
    return user.is_authenticated and user.profile.role == Profile.Role.TEACHER


def require_teacher(user):
    if not is_teacher(user):
        raise PermissionDenied("Teacher access is required.")


def require_student(user):
    if not user.is_authenticated or user.profile.role != Profile.Role.STUDENT:
        raise PermissionDenied("Student access is required.")


class RegistrationForm(UserCreationForm):
    email = forms.EmailField(required=True)
    first_name = forms.CharField(max_length=150, required=True, label="First name")
    last_name = forms.CharField(max_length=150, required=True, label="Last name")

    class Meta:
        model = User
        fields = ("username", "first_name", "last_name", "email")

    def clean_email(self):
        email = self.cleaned_data["email"].strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise ValidationError("An account with this email address already exists.")
        return email


class ClassroomLoginView(LoginView):
    template_name = "quizzes/login.html"
    redirect_authenticated_user = True


def login_view(request):
    return ClassroomLoginView.as_view()(request)


def register(request):
    if request.user.is_authenticated:
        return redirect("dashboard")
    form = RegistrationForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        user = form.save()
        login(request, user)
        messages.success(request, "Your student account is ready. Join a class with its code.")
        return redirect("dashboard")
    return render(request, "quizzes/register.html", {"form": form})


@login_required
def dashboard(request):
    if is_teacher(request.user):
        courses = Course.objects.filter(teacher=request.user).annotate(
            student_count=Count("enrollments", distinct=True),
            quiz_count=Count("quizzes", distinct=True),
        )
        quizzes = Quiz.objects.filter(course__teacher=request.user).select_related("course")
        attempts = Attempt.objects.filter(
            quiz__course__teacher=request.user, status=Attempt.Status.SUBMITTED
        ).select_related("quiz", "student").order_by("-submitted_at")[:8]
        context = {
            "courses": courses,
            "quizzes": quizzes[:6],
            "attempts": attempts,
            "published_count": quizzes.filter(status=Quiz.Status.PUBLISHED).count(),
            "pending_count": Attempt.objects.filter(
                quiz__course__teacher=request.user, status=Attempt.Status.SUBMITTED
            ).count(),
        }
        return render(request, "quizzes/teacher_dashboard.html", context)

    enrollments = Enrollment.objects.filter(student=request.user).select_related("course")
    enrolled_courses = [enrollment.course_id for enrollment in enrollments]
    quizzes = Quiz.objects.filter(
        course_id__in=enrolled_courses, status=Quiz.Status.PUBLISHED
    ).select_related("course").prefetch_related("questions")
    attempts = Attempt.objects.filter(student=request.user).select_related("quiz", "quiz__course")
    used_by_quiz = {}
    for attempt in attempts:
        used_by_quiz[attempt.quiz_id] = used_by_quiz.get(attempt.quiz_id, 0) + 1
    for quiz in quizzes:
        quiz.attempts_used = used_by_quiz.get(quiz.id, 0)
        quiz.attempts_remaining = max(0, quiz.max_attempts - quiz.attempts_used)
    return render(
        request,
        "quizzes/student_dashboard.html",
        {
            "enrollments": enrollments,
            "quizzes": quizzes,
            "attempts": attempts[:8],
            "used_by_quiz": used_by_quiz,
            "now": timezone.now(),
        },
    )


@login_required
def course_list(request):
    if is_teacher(request.user):
        courses = Course.objects.filter(teacher=request.user).annotate(
            student_count=Count("enrollments", distinct=True),
            quiz_count=Count("quizzes", distinct=True),
        )
        return render(request, "quizzes/courses.html", {"courses": courses, "teacher": True})
    enrollments = Enrollment.objects.filter(student=request.user).select_related("course")
    return render(
        request, "quizzes/courses.html", {"enrollments": enrollments, "teacher": False}
    )


@login_required
@require_POST
def create_course(request):
    require_teacher(request.user)
    name = request.POST.get("name", "").strip()
    if not name or len(name) > 120:
        messages.error(request, "Enter a class name of 1–120 characters.")
    else:
        Course.objects.create(teacher=request.user, name=name)
        messages.success(request, "Class created. Share its join code with your students.")
    return redirect("courses")


@login_required
@require_POST
def join_course(request):
    require_student(request.user)
    code = request.POST.get("join_code", "").strip().upper()
    course = Course.objects.filter(join_code=code).first()
    if course is None:
        messages.error(request, "That class code was not found. Check the code with your teacher.")
    else:
        _, created = Enrollment.objects.get_or_create(course=course, student=request.user)
        messages.success(
            request, "You joined the class." if created else "You are already in that class."
        )
    return redirect("courses")


def parse_questions(post_data):
    prompts = post_data.getlist("question_prompt")
    kinds = post_data.getlist("question_type")
    points = post_data.getlist("question_points")
    options_values = post_data.getlist("question_options")
    correct_values = post_data.getlist("question_correct")
    if not 1 <= len(prompts) <= 30 or not all(
        len(values) == len(prompts) for values in (kinds, points, options_values, correct_values)
    ):
        raise ValidationError("A quiz must have 1–30 complete questions.")

    questions = []
    for index, (prompt, kind, raw_points, raw_options, correct) in enumerate(
        zip(prompts, kinds, points, options_values, correct_values)
    ):
        prompt = prompt.strip()
        if not prompt or len(prompt) > 1000:
            raise ValidationError(f"Question {index + 1} needs a prompt of 1–1,000 characters.")
        if kind not in Question.Kind.values:
            raise ValidationError(f"Question {index + 1} has an unsupported question type.")
        try:
            question_points = int(raw_points)
        except (TypeError, ValueError):
            raise ValidationError(f"Question {index + 1} needs a valid point value.") from None
        if not 1 <= question_points <= 1000:
            raise ValidationError(f"Question {index + 1} must be worth 1–1,000 points.")
        options = [option.strip() for option in raw_options.splitlines() if option.strip()]
        correct = correct.strip()
        if kind == Question.Kind.MULTIPLE:
            if len(options) < 2 or correct not in options:
                raise ValidationError(
                    f"Question {index + 1} needs at least two choices and a matching correct answer."
                )
        elif kind == Question.Kind.SHORT and not correct:
            raise ValidationError(f"Question {index + 1} needs an answer key.")
        else:
            options = []
            correct = ""
        questions.append(
            {
                "prompt": prompt,
                "kind": kind,
                "points": question_points,
                "options": options,
                "correct_answer": correct,
                "position": index,
            }
        )
    return questions


def parse_due_at(value):
    value = value.strip()
    if not value:
        return None
    due_at = parse_datetime(value)
    if due_at is None:
        raise ValidationError("Enter a valid due date and time.")
    if timezone.is_naive(due_at):
        due_at = timezone.make_aware(due_at, timezone.get_current_timezone())
    return due_at


@login_required
def create_quiz(request):
    require_teacher(request.user)
    courses = Course.objects.filter(teacher=request.user)
    if request.method == "POST":
        try:
            course = get_object_or_404(courses, pk=request.POST.get("course"))
            title = request.POST.get("title", "").strip()
            if not title or len(title) > 160:
                raise ValidationError("Enter a quiz title of 1–160 characters.")
            description = request.POST.get("description", "").strip()
            try:
                max_attempts = int(request.POST.get("max_attempts", ""))
                time_limit = int(request.POST.get("time_limit_minutes", "0"))
            except ValueError:
                raise ValidationError("Attempts and time limit must be whole numbers.") from None
            if not 1 <= max_attempts <= 20 or not 0 <= time_limit <= 480:
                raise ValidationError("Choose 1–20 attempts and a time limit from 0–480 minutes.")
            questions = parse_questions(request.POST)
            due_at = parse_due_at(request.POST.get("due_at", ""))
            with transaction.atomic():
                quiz = Quiz.objects.create(
                    course=course,
                    created_by=request.user,
                    title=title,
                    description=description,
                    due_at=due_at,
                    max_attempts=max_attempts,
                    time_limit_minutes=time_limit,
                )
                Question.objects.bulk_create(
                    [Question(quiz=quiz, **question) for question in questions]
                )
                if request.POST.get("intent") == "publish":
                    quiz.status = Quiz.Status.PUBLISHED
                    quiz.published_at = timezone.now()
                    quiz.save(update_fields=["status", "published_at"])
            messages.success(request, "Quiz created and published." if quiz.status == Quiz.Status.PUBLISHED else "Draft saved.")
            return redirect("dashboard")
        except ValidationError as error:
            messages.error(request, " ".join(error.messages))
        except (TypeError, ValueError):
            messages.error(request, "Choose one of your classes and enter valid quiz settings.")
    return render(
        request,
        "quizzes/quiz_form.html",
        {"courses": courses, "question_types": Question.Kind.choices, "new_quiz": True},
    )


@login_required
def edit_quiz(request, quiz_id):
    require_teacher(request.user)
    quiz = get_object_or_404(
        Quiz.objects.prefetch_related("questions"),
        pk=quiz_id,
        course__teacher=request.user,
    )
    if quiz.status != Quiz.Status.DRAFT:
        messages.error(request, "Published quizzes are locked so existing attempts remain unchanged.")
        return redirect("dashboard")
    if request.method == "POST":
        try:
            course = get_object_or_404(Course, pk=request.POST.get("course"), teacher=request.user)
            title = request.POST.get("title", "").strip()
            if not title or len(title) > 160:
                raise ValidationError("Enter a quiz title of 1–160 characters.")
            try:
                max_attempts = int(request.POST.get("max_attempts", ""))
                time_limit = int(request.POST.get("time_limit_minutes", "0"))
            except ValueError:
                raise ValidationError("Attempts and time limit must be whole numbers.") from None
            if not 1 <= max_attempts <= 20 or not 0 <= time_limit <= 480:
                raise ValidationError("Choose 1–20 attempts and a time limit from 0–480 minutes.")
            questions = parse_questions(request.POST)
            due_at = parse_due_at(request.POST.get("due_at", ""))
            with transaction.atomic():
                quiz.course = course
                quiz.title = title
                quiz.description = request.POST.get("description", "").strip()
                quiz.due_at = due_at
                quiz.max_attempts = max_attempts
                quiz.time_limit_minutes = time_limit
                quiz.save()
                quiz.questions.all().delete()
                Question.objects.bulk_create(
                    [Question(quiz=quiz, **question) for question in questions]
                )
                if request.POST.get("intent") == "publish":
                    quiz.status = Quiz.Status.PUBLISHED
                    quiz.published_at = timezone.now()
                    quiz.save(update_fields=["status", "published_at"])
            messages.success(request, "Draft published." if quiz.status == Quiz.Status.PUBLISHED else "Draft saved.")
            return redirect("dashboard")
        except ValidationError as error:
            messages.error(request, " ".join(error.messages))
        except (TypeError, ValueError):
            messages.error(request, "Choose one of your classes and enter valid quiz settings.")
    return render(
        request,
        "quizzes/quiz_form.html",
        {
            "quiz": quiz,
            "courses": Course.objects.filter(teacher=request.user),
            "question_types": Question.Kind.choices,
            "new_quiz": False,
        },
    )


@login_required
@require_POST
def publish_quiz(request, quiz_id):
    require_teacher(request.user)
    quiz = get_object_or_404(Quiz, pk=quiz_id, course__teacher=request.user)
    if quiz.status != Quiz.Status.DRAFT:
        messages.error(request, "Only draft quizzes can be published.")
    elif not quiz.questions.exists():
        messages.error(request, "Add at least one question before publishing.")
    else:
        quiz.status = Quiz.Status.PUBLISHED
        quiz.published_at = timezone.now()
        quiz.save(update_fields=["status", "published_at"])
        messages.success(request, "Quiz published. Its questions are now locked.")
    return redirect("dashboard")


@login_required
@require_POST
def start_attempt(request, quiz_id):
    require_student(request.user)
    with transaction.atomic():
        quiz = get_object_or_404(Quiz.objects.select_for_update(), pk=quiz_id)
        if not Enrollment.objects.filter(course=quiz.course, student=request.user).exists():
            raise PermissionDenied("Enroll in this class before starting its quizzes.")
        if not quiz.is_open:
            messages.error(request, "This quiz is not currently accepting attempts.")
            return redirect("dashboard")
        used = Attempt.objects.filter(quiz=quiz, student=request.user).count()
        if used >= quiz.max_attempts:
            messages.error(request, "You have used all attempts allowed for this quiz.")
            return redirect("dashboard")
        attempt = Attempt.objects.create(
            quiz=quiz, student=request.user, attempt_number=used + 1
        )
    return redirect("take_attempt", attempt_id=attempt.pk)


def get_owned_attempt(user, attempt_id):
    if is_teacher(user):
        raise PermissionDenied("Only the student who started this attempt may access it.")
    return get_object_or_404(
        Attempt.objects.select_related("quiz", "quiz__course").prefetch_related("quiz__questions", "answers"),
        pk=attempt_id,
        student=user,
        quiz__course__enrollments__student=user,
    )


def attempt_deadline(attempt):
    deadlines = []
    if attempt.quiz.due_at:
        deadlines.append(attempt.quiz.due_at)
    if attempt.quiz.time_limit_minutes:
        deadlines.append(
            attempt.started_at + timezone.timedelta(minutes=attempt.quiz.time_limit_minutes)
        )
    return min(deadlines) if deadlines else None


@login_required
def take_attempt(request, attempt_id):
    require_student(request.user)
    attempt = get_owned_attempt(request.user, attempt_id)
    if attempt.status != Attempt.Status.IN_PROGRESS:
        messages.info(request, "This attempt has already been submitted.")
        return redirect("submissions")
    questions = list(attempt.quiz.questions.all())
    saved_answers = {answer.question_id: answer for answer in attempt.answers.all()}
    for question in questions:
        question.saved_answer = saved_answers.get(question.pk)
    return render(
        request,
        "quizzes/take_attempt.html",
        {
            "attempt": attempt,
            "questions": questions,
            "deadline": attempt_deadline(attempt),
            "max_upload_bytes": MAX_UPLOAD_BYTES,
        },
    )


def get_answer_text(request, question):
    if question.kind == Question.Kind.UPLOAD:
        return ""
    value = request.POST.get(f"answer_{question.pk}", "").strip()
    if len(value) > 10000:
        raise ValidationError("A response cannot exceed 10,000 characters.")
    if question.kind == Question.Kind.MULTIPLE and value and value not in question.options:
        raise ValidationError("Select one of the listed answer choices.")
    return value


def validate_upload(upload, question):
    extension = os.path.splitext(upload.name)[1].lower()
    if question.kind != Question.Kind.UPLOAD:
        raise ValidationError(f"{question.prompt}: this question does not accept a file.")
    if upload.size > MAX_UPLOAD_BYTES:
        raise ValidationError(f"{question.prompt}: file must be 8 MB or smaller.")
    if extension not in ALLOWED_UPLOAD_EXTENSIONS or upload.content_type not in ALLOWED_UPLOAD_TYPES:
        raise ValidationError(f"{question.prompt}: upload a JPG, PNG, WebP image, or PDF.")


@login_required
@require_POST
def save_attempt(request, attempt_id):
    require_student(request.user)
    attempt = get_owned_attempt(request.user, attempt_id)
    if attempt.status != Attempt.Status.IN_PROGRESS:
        return JsonResponse({"error": "This attempt has already been submitted."}, status=409)
    deadline = attempt_deadline(attempt)
    if deadline is not None and timezone.now() > deadline:
        return JsonResponse({"error": "The time limit has expired."}, status=409)

    try:
        with transaction.atomic():
            attempt = Attempt.objects.select_for_update().get(pk=attempt.pk)
            if attempt.status != Attempt.Status.IN_PROGRESS:
                return JsonResponse(
                    {"error": "This attempt has already been submitted."}, status=409
                )
            deadline = attempt_deadline(attempt)
            if deadline is not None and timezone.now() > deadline:
                return JsonResponse({"error": "The time limit has expired."}, status=409)
            questions = list(attempt.quiz.questions.all())
            for question in questions:
                key = f"answer_{question.pk}"
                upload = request.FILES.get(key)
                previous = Answer.objects.filter(attempt=attempt, question=question).first()
                if upload:
                    validate_upload(upload, question)
                    answer, _ = Answer.objects.get_or_create(
                        attempt=attempt, question=question
                    )
                    answer.upload = upload
                    answer.save(update_fields=["upload"])
                elif question.kind != Question.Kind.UPLOAD and key in request.POST:
                    value = get_answer_text(request, question)
                    if previous or value:
                        Answer.objects.update_or_create(
                            attempt=attempt,
                            question=question,
                            defaults={"text": value},
                        )
    except ValidationError as error:
        return JsonResponse({"error": " ".join(error.messages)}, status=400)
    return JsonResponse({"saved": True})


@login_required
@require_POST
def submit_attempt(request, attempt_id):
    require_student(request.user)
    attempt = get_owned_attempt(request.user, attempt_id)
    if attempt.status != Attempt.Status.IN_PROGRESS:
        messages.error(request, "This attempt was already submitted.")
        return redirect("submissions")
    questions = list(attempt.quiz.questions.all())
    now = timezone.now()
    deadline = attempt_deadline(attempt)
    expired = deadline is not None and now > deadline
    prepared = []
    saved_answers = {answer.question_id: answer for answer in attempt.answers.all()}
    try:
        for question in questions:
            previous = saved_answers.get(question.pk)
            upload = None if expired else request.FILES.get(f"answer_{question.pk}")
            if upload:
                validate_upload(upload, question)
            if question.kind == Question.Kind.UPLOAD:
                value = ""
                if not expired and not upload and not (previous and previous.upload):
                    raise ValidationError(f"{question.prompt}: attach a file before submitting.")
            else:
                value = previous.text if expired and previous else (
                    "" if expired else get_answer_text(request, question)
                )
                if not expired and not value:
                    raise ValidationError(f"{question.prompt}: answer this question before submitting.")
            prepared.append((question, value, upload))
    except ValidationError as error:
        messages.error(request, " ".join(error.messages))
        return redirect("take_attempt", attempt_id=attempt.pk)

    all_auto_graded = True
    automatic_total = Decimal("0")
    with transaction.atomic():
        attempt = Attempt.objects.select_for_update().get(pk=attempt.pk)
        if attempt.status != Attempt.Status.IN_PROGRESS:
            messages.error(request, "This attempt was already submitted.")
            return redirect("submissions")
        for question, value, upload in prepared:
            answer, _ = Answer.objects.get_or_create(attempt=attempt, question=question)
            if upload:
                answer.upload = upload
            answer.text = value
            if question.kind == Question.Kind.MULTIPLE:
                answer.points_awarded = (
                    Decimal(question.points)
                    if value and value.casefold() == question.correct_answer.casefold()
                    else Decimal("0")
                )
                automatic_total += answer.points_awarded
            elif question.kind == Question.Kind.SHORT:
                answer.points_awarded = (
                    Decimal(question.points)
                    if value and value.casefold() == question.correct_answer.strip().casefold()
                    else Decimal("0")
                )
                automatic_total += answer.points_awarded
            else:
                answer.points_awarded = None
                all_auto_graded = False
            answer.save()

        attempt.status = Attempt.Status.GRADED if all_auto_graded else Attempt.Status.SUBMITTED
        attempt.score = automatic_total if all_auto_graded else None
        attempt.submitted_at = now
        attempt.save(update_fields=["status", "score", "submitted_at"])
    messages.success(
        request,
        "Time expired; your last saved answers were submitted."
        if expired
        else "Attempt submitted and graded."
        if all_auto_graded
        else "Attempt submitted. Your teacher will review your written answers.",
    )
    return redirect("submissions")


@login_required
def submissions(request):
    if is_teacher(request.user):
        attempts = Attempt.objects.filter(quiz__course__teacher=request.user).select_related(
            "quiz", "quiz__course", "student"
        ).prefetch_related("answers")
        course_id = request.GET.get("course")
        if course_id and course_id.isdigit():
            attempts = attempts.filter(quiz__course_id=course_id)
        return render(
            request,
            "quizzes/submissions.html",
            {
                "attempts": attempts,
                "courses": Course.objects.filter(teacher=request.user),
                "selected_course": course_id or "",
                "teacher": True,
            },
        )
    attempts = Attempt.objects.filter(student=request.user).select_related(
        "quiz", "quiz__course"
    ).prefetch_related("answers")
    return render(
        request, "quizzes/submissions.html", {"attempts": attempts, "teacher": False}
    )


@login_required
def grade_attempt(request, attempt_id):
    require_teacher(request.user)
    attempt = get_object_or_404(
        Attempt.objects.select_related("quiz", "student").prefetch_related(
            "quiz__questions", "answers"
        ),
        pk=attempt_id,
        quiz__course__teacher=request.user,
        status__in=[Attempt.Status.SUBMITTED, Attempt.Status.GRADED],
    )
    questions = list(attempt.quiz.questions.all())
    answers = {answer.question_id: answer for answer in attempt.answers.all()}
    for question in questions:
        question.answer = answers.get(question.pk)
    if request.method == "POST":
        total = Decimal("0")
        updates = []
        try:
            for question in questions:
                answer = answers.get(question.pk)
                if answer is None:
                    raise ValidationError("An answer is missing. Refresh and try again.")
                try:
                    points = Decimal(request.POST.get(f"points_{question.pk}", ""))
                except InvalidOperation:
                    raise ValidationError(f"Enter a valid score for: {question.prompt}") from None
                if points < 0 or points > question.points:
                    raise ValidationError(
                        f"Points for each answer must be from 0 to {question.points}."
                    )
                answer.feedback = request.POST.get(f"feedback_{question.pk}", "").strip()[:5000]
                answer.points_awarded = points
                total += points
                updates.append(answer)
        except ValidationError as error:
            messages.error(request, " ".join(error.messages))
        else:
            with transaction.atomic():
                for answer in updates:
                    answer.save(update_fields=["points_awarded", "feedback"])
                attempt.score = total
                attempt.status = Attempt.Status.GRADED
                attempt.save(update_fields=["score", "status"])
            messages.success(request, "Grade saved and released to the student.")
            return redirect("submissions")
    return render(
        request,
        "quizzes/grade_attempt.html",
        {"attempt": attempt, "questions": questions},
    )


@login_required
def export_submissions(request):
    require_teacher(request.user)
    attempts = Attempt.objects.filter(quiz__course__teacher=request.user).select_related(
        "quiz", "quiz__course", "student"
    ).order_by("quiz__title", "student__username", "attempt_number")
    course_id = request.GET.get("course")
    if course_id and course_id.isdigit():
        attempts = attempts.filter(quiz__course_id=course_id)
    response = HttpResponse(content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = 'attachment; filename="classroom-submissions.csv"'
    response.write("\ufeff")
    writer = csv.writer(response)
    writer.writerow(
        ["Course", "Quiz", "Student", "Attempt", "Status", "Submitted at", "Score", "Total points"]
    )
    for attempt in attempts:
        writer.writerow(
            [
                safe_spreadsheet_cell(attempt.quiz.course.name),
                safe_spreadsheet_cell(attempt.quiz.title),
                safe_spreadsheet_cell(
                    attempt.student.get_full_name() or attempt.student.username
                ),
                attempt.attempt_number,
                attempt.get_status_display(),
                timezone.localtime(attempt.submitted_at).isoformat() if attempt.submitted_at else "",
                attempt.score if attempt.score is not None else "",
                attempt.quiz.total_points,
            ]
        )
    return response


def safe_spreadsheet_cell(value):
    value = str(value)
    if value.startswith(("=", "+", "-", "@", "\t", "\r")):
        return f"'{value}"
    return value


@login_required
def download_answer(request, answer_id):
    answer = get_object_or_404(
        Answer.objects.select_related("attempt", "attempt__student", "attempt__quiz__course"),
        pk=answer_id,
    )
    if not answer.upload:
        raise PermissionDenied("This answer does not contain a file.")
    if is_teacher(request.user):
        if answer.attempt.quiz.course.teacher_id != request.user.id:
            raise PermissionDenied("You do not have access to this class submission.")
    elif answer.attempt.student_id != request.user.id:
        raise PermissionDenied("You can only view your own submission files.")
    content_type = mimetypes.guess_type(answer.upload.name)[0] or "application/octet-stream"
    response = FileResponse(
        answer.upload.open("rb"),
        as_attachment=True,
        filename=os.path.basename(answer.upload.name),
        content_type=content_type,
    )
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    return response
