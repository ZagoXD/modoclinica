from apps.tenants.models import Tenant
from rest_framework_simplejwt.authentication import JWTAuthentication


class TenantContextMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.tenant = None
        user = getattr(request, "user", None)
        if user and user.is_authenticated and getattr(user, "tenant_id", None):
            request.tenant = request.user.tenant
        else:
            jwt_auth = JWTAuthentication()
            try:
                user_auth_tuple = jwt_auth.authenticate(request)
            except Exception:
                user_auth_tuple = None
            if user_auth_tuple:
                request.user = user_auth_tuple[0]
                request.tenant = request.user.tenant
            tenant_slug = request.headers.get("X-Tenant-Slug") or request.GET.get("tenant_slug")
            if not request.tenant and tenant_slug:
                request.tenant = Tenant.objects.filter(slug=tenant_slug, active=True).first()
        return self.get_response(request)
