using Odonto.Api.Identity;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class AuthorizationTests
{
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
}
