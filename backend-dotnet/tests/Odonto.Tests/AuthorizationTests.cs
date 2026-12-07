using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class AuthorizationTests
{
    [Theory]
    [InlineData("admin", "admin", true)]
    [InlineData("reception", "reception", true)]
    [InlineData("dentist", "reception", false)]
    [InlineData("operator", "admin", false)]
    [InlineData("admin", "Admin", false)]
    public void ChecksTheExplicitAllowedRoles(string actual, string required, bool allowed)
    {
        var actor = new Actor(Guid.NewGuid(), Guid.NewGuid(), null, actual, false);
        if (allowed)
        {
            actor.RequireRole(required);
            return;
        }

        Assert.Equal("forbidden", Assert.Throws<ApiException>(() =>
            actor.RequireRole(required)).Code);
    }

    [Theory]
    [InlineData("admin", false, true)]
    [InlineData("dentist", false, true)]
    [InlineData("reception", false, false)]
    [InlineData("reception", true, true)]
    [InlineData("operator", true, false)]
    public void NotesGrantExpandsOnlyReceptionAccess(string role, bool grant, bool allowed)
    {
        var actor = new Actor(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), role, grant);
        if (allowed)
        {
            actor.RequireNotes();
            return;
        }

        Assert.Equal("forbidden", Assert.Throws<ApiException>(actor.RequireNotes).Code);
    }

    [Fact]
    public void DentistCannotSeeAnotherDentistScope()
    {
        var id = Guid.NewGuid();
        var actor = new Actor(Guid.NewGuid(), Guid.NewGuid(), id, "dentist", false);

        actor.RequireDentistScope(id);
        Assert.Equal(404, Assert.Throws<ApiException>(() =>
            actor.RequireDentistScope(Guid.NewGuid())).Status);
    }

    [Fact]
    public void DentistWithoutAssociationCannotUseAnyDentistScope()
    {
        var actor = new Actor(Guid.NewGuid(), Guid.NewGuid(), null, "dentist", false);

        Assert.Equal(404, Assert.Throws<ApiException>(() =>
            actor.RequireDentistScope(Guid.NewGuid())).Status);
    }

    [Fact]
    public void ReceptionRequiresExplicitGrantToReadNotes()
    {
        var actor = new Actor(Guid.NewGuid(), Guid.NewGuid(), null, "reception", false);

        Assert.Equal(403, Assert.Throws<ApiException>(actor.RequireNotes).Status);
        (actor with { NotesAccess = true }).RequireNotes();
    }

    [Fact]
    public void PlatformOperatorHasNoImplicitClinic()
    {
        var actor = new Actor(Guid.NewGuid(), null, null, "operator", false);

        Assert.Equal(403, Assert.Throws<ApiException>(() => actor.RequireClinic()).Status);
    }

    [Fact]
    public void ReceptionCanSelectAProfessionalWithinItsClinic()
    {
        var clinic = Guid.NewGuid();
        var actor = new Actor(Guid.NewGuid(), clinic, null, "reception", false);
        Assert.Equal(clinic, actor.RequireClinic());
        actor.RequireDentistScope(Guid.NewGuid());
    }
}
