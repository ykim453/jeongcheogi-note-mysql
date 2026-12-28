from django.urls import path

from note import views

urlpatterns = [
    path("", views.index, name="index"),
    path("app.js", views.app_script, name="app_script"),
    path("healthz", views.healthz, name="healthz"),
    path("api/catalog", views.catalog, name="catalog"),
    path("api/practice/<str:round_id>", views.practice, name="practice"),
    path("api/catalog/cbt/<int:exam_ref>/<int:number>", views.cbt_question, name="cbt_question"),
    path("api/tutor", views.tutor, name="tutor"),
    path("api/import", views.import_questions, name="import_questions"),
]
