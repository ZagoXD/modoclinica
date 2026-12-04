using Odonto.Api.Clinics;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class PatientRulesTests
{
    [Fact]
    public void NormalizesValidOptionalIdentification()
    {
        Assert.Null(PatientRules.Cpf(null));
        Assert.Equal("52998224725", PatientRules.Cpf("529.982.247-25"));
        Assert.Throws<ApiException>(() => PatientRules.Cpf("111.111.111-11"));
        Assert.Equal("11987654321", PatientRules.Phone("+55 (11) 98765-4321"));
    }

    [Fact]
    public void BirthdayIsTheFirstAdultDay()
    {
        var birth = new DateOnly(2008, 12, 3);
        Assert.True(PatientRules.IsMinor(birth, new DateOnly(2026, 12, 2)));
        Assert.False(PatientRules.IsMinor(birth, new DateOnly(2026, 12, 3)));
    }
}
