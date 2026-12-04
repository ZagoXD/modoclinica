using Odonto.Api.Clinics;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class PatientRulesTests
{
    [Theory]
    [InlineData(null, null)]
    [InlineData(" \t", null)]
    [InlineData("52998224725", "52998224725")]
    [InlineData("529.982.247-25", "52998224725")]
    [InlineData(" 529 982 247 25 ", "52998224725")]
    [InlineData("012.345.678-90", "01234567890")]
    public void NormalizesValidOptionalIdentification(string? input, string? normalized)
    {
        Assert.Equal(normalized, PatientRules.Cpf(input));
    }

    [Theory]
    [InlineData("000.000.000-00")]
    [InlineData("111.111.111-11")]
    [InlineData("52998224726")]
    [InlineData("52998224715")]
    [InlineData("5299822472")]
    [InlineData("529982247250")]
    [InlineData("529.982.247/25")]
    [InlineData("5299822472５")]
    [InlineData("CPF 52998224725")]
    public void ReportsInvalidCpf(string input)
    {
        var error = Assert.Throws<ApiException>(() => PatientRules.Cpf(input));
        Assert.Equal((400, "invalid_cpf"), (error.Status, error.Code));
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("   ", null)]
    [InlineData("11987654321", "11987654321")]
    [InlineData("+55 (11) 98765-4321", "11987654321")]
    [InlineData("(11) 2345-6789", "1123456789")]
    [InlineData("+55 (11) 2345-6789", "1123456789")]
    [InlineData("(55) 2345-6789", "5523456789")]
    [InlineData("(55) 98765-4321", "55987654321")]
    public void NormalizesPhoneWithoutStrippingAreaCode(string? input, string? normalized)
    {
        Assert.Equal(normalized, PatientRules.Phone(input));
    }

    [Theory]
    [InlineData("98765-4321")]
    [InlineData("119876543210")]
    [InlineData("+54 (11) 98765-4321")]
    [InlineData("1198765432１")]
    [InlineData("11987654321 ramal 2")]
    [InlineData("((                   11 98765-4321 ))")]
    public void ReportsInvalidPhone(string input)
    {
        var error = Assert.Throws<ApiException>(() => PatientRules.Phone(input));
        Assert.Equal((400, "invalid_phone"), (error.Status, error.Code));
    }

    [Theory]
    [InlineData(-1, true)]
    [InlineData(0, false)]
    [InlineData(1, false)]
    public void BirthdayIsTheFirstAdultDay(int daysRelativeToBirthday, bool minor)
    {
        var birth = new DateOnly(2008, 12, 3);
        var asOf = new DateOnly(2026, 12, 3).AddDays(daysRelativeToBirthday);
        Assert.Equal(minor, PatientRules.IsMinor(birth, asOf));
    }
}
