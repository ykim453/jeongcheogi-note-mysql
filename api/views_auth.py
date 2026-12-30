import unicodedata

from django.contrib.auth import authenticate, get_user_model, login, logout
from django.db import IntegrityError, transaction
from django.views.decorators.csrf import ensure_csrf_cookie

from api.errors import ApiError, api_endpoint, json_response, parse_json_body
from api.models import Notebook

User = get_user_model()


def normalize_username(raw) -> str:
    if not isinstance(raw, str):
        raise ApiError(400, "아이디를 입력해 주세요.", "invalid_account_id")
    normalized = unicodedata.normalize("NFKC", raw).strip().lower()
    if not normalized:
        raise ApiError(400, "아이디를 입력해 주세요.", "invalid_account_id")
    if len(normalized) > 100:
        raise ApiError(400, "아이디는 100자 이하로 입력해 주세요.", "invalid_account_id")
    return normalized


def validate_password(raw) -> str:
    if not isinstance(raw, str) or not raw:
        raise ApiError(400, "비밀번호를 입력해 주세요.", "empty_password")
    if len(raw) > 200:
        raise ApiError(400, "비밀번호가 너무 길어요.", "invalid_password")
    return raw


def _user_payload(user) -> dict:
    return {"id": str(user.pk), "username": user.username}


@api_endpoint
def register(request):
    if request.method != "POST":
        raise ApiError(405, "허용되지 않은 요청 방식이에요.", "method_not_allowed")
    body = parse_json_body(request)
    username = normalize_username(body.get("username"))
    password = validate_password(body.get("password"))

    if User.objects.filter(username=username).exists():
        raise ApiError(409, "이미 사용 중인 아이디예요.", "user_already_exists")

    try:
        with transaction.atomic():
            user = User.objects.create_user(username=username, password=password)
            Notebook.objects.create(user=user)
    except IntegrityError as exc:
        raise ApiError(409, "이미 사용 중인 아이디예요.", "user_already_exists") from exc

    login(request, user)
    return json_response({"authenticated": True, "user": _user_payload(user)}, status=201)


@api_endpoint
def login_view(request):
    if request.method != "POST":
        raise ApiError(405, "허용되지 않은 요청 방식이에요.", "method_not_allowed")
    body = parse_json_body(request)
    username = normalize_username(body.get("username"))
    password = validate_password(body.get("password"))

    user = authenticate(request, username=username, password=password)
    if user is None:
        raise ApiError(401, "아이디 또는 비밀번호를 확인해 주세요.", "invalid_credentials")

    login(request, user)
    return json_response({"authenticated": True, "user": _user_payload(user)}, status=200)


@api_endpoint
def logout_view(request):
    if request.method != "POST":
        raise ApiError(405, "허용되지 않은 요청 방식이에요.", "method_not_allowed")
    logout(request)
    return json_response({"authenticated": False, "user": None}, status=200)


@ensure_csrf_cookie
@api_endpoint
def me(request):
    if request.method != "GET":
        raise ApiError(405, "허용되지 않은 요청 방식이에요.", "method_not_allowed")
    if not request.user.is_authenticated:
        return json_response({"authenticated": False, "user": None}, status=200)
    return json_response({"authenticated": True, "user": _user_payload(request.user)}, status=200)
