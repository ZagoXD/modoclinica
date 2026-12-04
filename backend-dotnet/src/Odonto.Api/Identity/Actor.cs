using Odonto.Api.Infrastructure;

namespace Odonto.Api.Identity;

public sealed record Actor(Guid Id, Guid? ClinicId, Guid? DentistId, string Role, bool NotesAccess)
{
    public Guid RequireClinic()
    {
        return ClinicId ?? throw ApiException.Forbidden();
    }

    public void RequireRole(params string[] roles)
    {
        if (!roles.Contains(Role, StringComparer.Ordinal))
        {
            throw ApiException.Forbidden();
        }
    }

    public void RequireDentistScope(Guid dentistId)
    {
        RequireClinic();
        if (Role == "dentist" && DentistId != dentistId)
        {
            throw ApiException.NotFound();
        }
    }

    public void RequireNotes()
    {
        if (Role is not ("admin" or "dentist") && !(Role == "reception" && NotesAccess))
        {
            throw ApiException.Forbidden();
        }
    }
}
