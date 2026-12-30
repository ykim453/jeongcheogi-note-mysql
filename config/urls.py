from django.urls import path

from api import views_ai, views_auth, views_documents, views_notebook, views_visits, views_web

urlpatterns = [
    # Health check
    path("healthz", views_web.healthz, name="healthz"),
    # Auth
    path("api/auth/register", views_auth.register, name="auth_register"),
    path("api/auth/login", views_auth.login_view, name="auth_login"),
    path("api/auth/logout", views_auth.logout_view, name="auth_logout"),
    path("api/auth/me", views_auth.me, name="auth_me"),
    # Notebook sync
    path("api/notebook", views_notebook.notebook, name="notebook"),
    path("api/notebook/reset", views_notebook.notebook_reset, name="notebook_reset"),
    # Attached study documents
    path("api/documents", views_documents.documents_collection, name="documents_upload"),
    path("api/documents/<str:doc_id>", views_documents.document_detail, name="documents_detail"),
    # AI tutor & PDF/image question import
    path("api/tutor", views_ai.tutor, name="ai_tutor"),
    path("api/import", views_ai.import_questions, name="ai_import"),
    # Visit metrics
    path("api/visits", views_visits.visits_record, name="visits_record"),
    path("api/visits/report", views_visits.visits_report, name="visits_report"),
    # React SPA routes
    path("", views_web.spa_index, name="spa_root"),
    path("practice", views_web.spa_index, name="spa_practice"),
    path("review", views_web.spa_index, name="spa_review"),
    path("library", views_web.spa_index, name="spa_library"),
    path("insights", views_web.spa_index, name="spa_insights"),
]
