from django.contrib import admin

from quizzes.models import Answer, Attempt, Course, Enrollment, Profile, Question, Quiz


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "role")
    list_filter = ("role",)
    search_fields = ("user__username", "user__email")


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ("name", "teacher", "join_code")
    search_fields = ("name", "teacher__username")


class QuestionInline(admin.TabularInline):
    model = Question
    extra = 0


@admin.register(Quiz)
class QuizAdmin(admin.ModelAdmin):
    list_display = ("title", "course", "status", "due_at")
    list_filter = ("status", "course")
    inlines = [QuestionInline]


admin.site.register(Enrollment)
admin.site.register(Attempt)
admin.site.register(Answer)
