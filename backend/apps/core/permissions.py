from rest_framework.permissions import BasePermission


class RolePermission(BasePermission):
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.user.is_superuser:
            return True
        permission_code = getattr(view, "required_permission_code", None)
        method_map = getattr(view, "required_permission_method_map", {})
        action_map = getattr(view, "required_permission_map", {})
        permission_code = method_map.get(request.method.upper(), permission_code)
        permission_code = action_map.get(getattr(view, "action", ""), permission_code)
        if not permission_code:
            return True
        return request.user.has_permission_code(permission_code)
