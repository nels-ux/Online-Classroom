import tempfile

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from quizzes.models import Answer, Attempt, Course, Enrollment, Profile, Question, Quiz


User = get_user_model()


class ClassroomWorkflowTests(TestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(
            username="teacher", password="StrongTeacherPass123"
        )
        self.teacher.profile.role = Profile.Role.TEACHER
        self.teacher.profile.save(update_fields=["role"])
        self.student = User.objects.create_user(
            username="student", password="StrongStudentPass123"
        )
        self.course = Course.objects.create(teacher=self.teacher, name="Biology")
        self.quiz = Quiz.objects.create(
            course=self.course,
            created_by=self.teacher,
            title="Cell biology",
            status=Quiz.Status.PUBLISHED,
            max_attempts=1,
        )
        self.question = Question.objects.create(
            quiz=self.quiz,
            prompt="Which organelle produces energy?",
            kind=Question.Kind.MULTIPLE,
            options=["Nucleus", "Mitochondrion"],
            correct_answer="Mitochondrion",
            points=2,
        )

    def enroll_student(self):
        return Enrollment.objects.create(course=self.course, student=self.student)

    def test_registration_creates_a_student_and_stays_behind_auth(self):
        response = self.client.post(
            reverse("register"),
            {
                "username": "newstudent",
                "first_name": "New",
                "last_name": "Student",
                "email": "newstudent@example.com",
                "password1": "StrongStudentPass456!",
                "password2": "StrongStudentPass456!",
            },
        )
        self.assertRedirects(response, reverse("dashboard"))
        user = User.objects.get(username="newstudent")
        self.assertEqual(user.profile.role, Profile.Role.STUDENT)
        self.assertEqual(self.client.get(reverse("courses")).status_code, 200)

    def test_student_cannot_attempt_a_quiz_for_another_class(self):
        self.client.force_login(self.student)
        response = self.client.post(reverse("start_attempt", args=[self.quiz.pk]))
        self.assertEqual(response.status_code, 403)
        self.assertFalse(Attempt.objects.filter(quiz=self.quiz).exists())

    def test_student_attempt_page_does_not_expose_answer_key_fields(self):
        self.enroll_student()
        self.client.force_login(self.student)
        self.client.post(reverse("start_attempt", args=[self.quiz.pk]))
        attempt = Attempt.objects.get(quiz=self.quiz, student=self.student)
        response = self.client.get(reverse("take_attempt", args=[attempt.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, "correct_answer")

    def test_student_submits_and_auto_grades_with_attempt_limit(self):
        self.enroll_student()
        self.client.force_login(self.student)
        response = self.client.post(reverse("start_attempt", args=[self.quiz.pk]))
        attempt = Attempt.objects.get(quiz=self.quiz, student=self.student)
        self.assertRedirects(response, reverse("take_attempt", args=[attempt.pk]))
        response = self.client.post(
            reverse("submit_attempt", args=[attempt.pk]),
            {f"answer_{self.question.pk}": "Mitochondrion"},
        )
        attempt.refresh_from_db()
        self.assertRedirects(response, reverse("submissions"))
        self.assertEqual(attempt.status, Attempt.Status.GRADED)
        self.assertEqual(attempt.score, 2)

        self.client.post(reverse("start_attempt", args=[self.quiz.pk]))
        self.assertEqual(Attempt.objects.filter(quiz=self.quiz, student=self.student).count(), 1)

    def test_answers_autosave_and_resume_before_submission(self):
        self.enroll_student()
        self.client.force_login(self.student)
        self.client.post(reverse("start_attempt", args=[self.quiz.pk]))
        attempt = Attempt.objects.get(quiz=self.quiz, student=self.student)
        response = self.client.post(
            reverse("save_attempt", args=[attempt.pk]),
            {f"answer_{self.question.pk}": "Mitochondrion"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"saved": True})
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, Attempt.Status.IN_PROGRESS)
        self.assertEqual(
            attempt.answers.get(question=self.question).text,
            "Mitochondrion",
        )
        response = self.client.get(reverse("take_attempt", args=[attempt.pk]))
        self.assertContains(response, 'value="Mitochondrion"')

    def test_expired_attempt_is_graded_from_last_server_saved_answer(self):
        self.enroll_student()
        attempt = Attempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            attempt_number=1,
            started_at=timezone.now() - timezone.timedelta(minutes=2),
        )
        self.quiz.time_limit_minutes = 1
        self.quiz.save(update_fields=["time_limit_minutes"])
        Answer.objects.create(
            attempt=attempt,
            question=self.question,
            text="Mitochondrion",
        )
        self.client.force_login(self.student)
        self.client.post(reverse("submit_attempt", args=[attempt.pk]), {})
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, Attempt.Status.GRADED)
        self.assertEqual(attempt.score, 2)

    def test_autosave_rejects_changes_after_the_server_deadline(self):
        self.enroll_student()
        self.quiz.time_limit_minutes = 1
        self.quiz.save(update_fields=["time_limit_minutes"])
        attempt = Attempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            attempt_number=1,
            started_at=timezone.now() - timezone.timedelta(minutes=2),
        )
        self.client.force_login(self.student)
        response = self.client.post(
            reverse("save_attempt", args=[attempt.pk]),
            {f"answer_{self.question.pk}": "Mitochondrion"},
        )
        self.assertEqual(response.status_code, 409)
        self.assertFalse(attempt.answers.exists())

    def test_empty_answers_cannot_be_submitted_directly(self):
        self.enroll_student()
        self.client.force_login(self.student)
        self.client.post(reverse("start_attempt", args=[self.quiz.pk]))
        attempt = Attempt.objects.get(quiz=self.quiz, student=self.student)
        response = self.client.post(reverse("submit_attempt", args=[attempt.pk]), {})
        self.assertRedirects(response, reverse("take_attempt", args=[attempt.pk]))
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, Attempt.Status.IN_PROGRESS)
        self.assertFalse(attempt.answers.exists())

    def test_written_answer_is_hidden_until_a_teacher_grades_it(self):
        self.enroll_student()
        self.question.kind = Question.Kind.ESSAY
        self.question.options = []
        self.question.correct_answer = ""
        self.question.save()
        self.client.force_login(self.student)
        self.client.post(reverse("start_attempt", args=[self.quiz.pk]))
        attempt = Attempt.objects.get(quiz=self.quiz, student=self.student)
        self.client.post(
            reverse("submit_attempt", args=[attempt.pk]),
            {f"answer_{self.question.pk}": "A student's explanation."},
        )
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, Attempt.Status.SUBMITTED)
        self.assertIsNone(attempt.score)
        self.assertEqual(
            self.client.post(
                reverse("grade_attempt", args=[attempt.pk]),
                {f"points_{self.question.pk}": "2"},
            ).status_code,
            403,
        )

        self.client.force_login(self.teacher)
        response = self.client.post(
            reverse("grade_attempt", args=[attempt.pk]),
            {f"points_{self.question.pk}": "1.5", f"feedback_{self.question.pk}": "Clear explanation."},
        )
        attempt.refresh_from_db()
        self.assertRedirects(response, reverse("submissions"))
        self.assertEqual(attempt.status, Attempt.Status.GRADED)
        self.assertEqual(attempt.score, 1.5)

    def test_teacher_cannot_edit_or_publish_another_teachers_quiz(self):
        other = User.objects.create_user(username="other", password="StrongTeacherPass789")
        other.profile.role = Profile.Role.TEACHER
        other.profile.save(update_fields=["role"])
        self.client.force_login(other)
        self.assertEqual(self.client.get(reverse("edit_quiz", args=[self.quiz.pk])).status_code, 404)
        self.assertEqual(self.client.post(reverse("publish_quiz", args=[self.quiz.pk])).status_code, 404)

    def test_due_date_prevents_new_attempts(self):
        self.enroll_student()
        self.quiz.due_at = timezone.now() - timezone.timedelta(minutes=1)
        self.quiz.save(update_fields=["due_at"])
        self.client.force_login(self.student)
        self.client.post(reverse("start_attempt", args=[self.quiz.pk]))
        self.assertFalse(Attempt.objects.filter(quiz=self.quiz, student=self.student).exists())

    def test_csv_export_is_only_available_to_a_teacher(self):
        self.client.force_login(self.student)
        self.assertEqual(self.client.get(reverse("export_submissions")).status_code, 403)
        self.client.force_login(self.teacher)
        response = self.client.get(reverse("export_submissions"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "text/csv; charset=utf-8")

    def test_csv_export_neutralizes_spreadsheet_formulas(self):
        self.quiz.title = "=HYPERLINK(\"https://example.invalid\")"
        self.quiz.save(update_fields=["title"])
        Attempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            attempt_number=1,
            status=Attempt.Status.GRADED,
            submitted_at=timezone.now(),
            score=0,
        )
        self.client.force_login(self.teacher)
        response = self.client.get(reverse("export_submissions"))
        self.assertContains(response, "'=HYPERLINK")

    def test_student_uploads_are_private_to_the_student_and_class_teacher(self):
        self.enroll_student()
        attempt = Attempt.objects.create(
            quiz=self.quiz,
            student=self.student,
            attempt_number=1,
            status=Attempt.Status.SUBMITTED,
            submitted_at=timezone.now(),
        )
        upload_question = Question.objects.create(
            quiz=self.quiz,
            prompt="Attach a worksheet.",
            kind=Question.Kind.UPLOAD,
            points=1,
            position=1,
        )
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                answer = Answer.objects.create(attempt=attempt, question=upload_question)
                answer.upload.save("worksheet.pdf", ContentFile(b"test file contents"))
                self.client.force_login(self.student)
                response = self.client.get(reverse("download_answer", args=[answer.pk]))
                self.assertEqual(response.status_code, 200)
                self.assertIn(b"test file contents", b"".join(response.streaming_content))

                stranger = User.objects.create_user(
                    username="stranger", password="StrongStrangerPass123"
                )
                self.client.force_login(stranger)
                self.assertEqual(
                    self.client.get(reverse("download_answer", args=[answer.pk])).status_code, 403
                )

                other_teacher = User.objects.create_user(
                    username="otherteacher", password="StrongOtherTeacherPass123"
                )
                other_teacher.profile.role = Profile.Role.TEACHER
                other_teacher.profile.save(update_fields=["role"])
                self.client.force_login(other_teacher)
                self.assertEqual(
                    self.client.get(reverse("download_answer", args=[answer.pk])).status_code, 403
                )
