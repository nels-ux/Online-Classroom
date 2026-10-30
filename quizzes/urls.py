from django.contrib.auth import views as auth_views
from django.urls import path

from quizzes import views


urlpatterns = [
    path("", views.dashboard, name="dashboard"),
    path("accounts/login/", views.login_view, name="login"),
    path("accounts/register/", views.register, name="register"),
    path("accounts/logout/", auth_views.LogoutView.as_view(), name="logout"),
    path("courses/", views.course_list, name="courses"),
    path("courses/create/", views.create_course, name="create_course"),
    path("courses/join/", views.join_course, name="join_course"),
    path("quizzes/create/", views.create_quiz, name="create_quiz"),
    path("quizzes/<int:quiz_id>/edit/", views.edit_quiz, name="edit_quiz"),
    path("quizzes/<int:quiz_id>/publish/", views.publish_quiz, name="publish_quiz"),
    path("quizzes/<int:quiz_id>/start/", views.start_attempt, name="start_attempt"),
    path("attempts/<int:attempt_id>/", views.take_attempt, name="take_attempt"),
    path("attempts/<int:attempt_id>/save/", views.save_attempt, name="save_attempt"),
    path("attempts/<int:attempt_id>/submit/", views.submit_attempt, name="submit_attempt"),
    path("submissions/", views.submissions, name="submissions"),
    path("submissions/export.csv", views.export_submissions, name="export_submissions"),
    path("submissions/<int:attempt_id>/grade/", views.grade_attempt, name="grade_attempt"),
    path("files/<int:answer_id>/", views.download_answer, name="download_answer"),
]
