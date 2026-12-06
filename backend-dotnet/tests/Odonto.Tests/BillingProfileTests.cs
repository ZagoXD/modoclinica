using Odonto.Api.Billing;
using Odonto.Api.Infrastructure;
using Xunit;

namespace Odonto.Tests;

public sealed class BillingProfileTests
{
    [Theory]
    [InlineData("cpf", "529.982.247-25", "52998224725")]
    [InlineData("cnpj", "04.252.011/0001-10", "04252011000110")]
    [InlineData("cnpj", "12.abc.345/01de-35", "12ABC34501DE35")]
    public void ProfileCanonicalizesTheDocumentAndEmail(string kind, string entered, string expected)
    {
        var profile = BillingProfiles.Normalize(new("  Clínica Sintética  ", "Fiscal@clinic.example.test", kind, entered));
        Assert.Equal(new BillingProfile("Clínica Sintética", "fiscal@clinic.example.test", kind, expected), profile);
    }

    [Theory]
    [InlineData("other", "04252011000110", "invalid_document_type")]
    [InlineData("cpf", "52998224720", "invalid_cpf")]
    [InlineData("cnpj", "123", "invalid_cnpj")]
    [InlineData("cnpj", "00000000000000", "invalid_cnpj")]
    [InlineData("cnpj", "12@BC34501DE35", "invalid_cnpj")]
    [InlineData("cnpj", "12ABC34501DEB5", "invalid_cnpj")]
    [InlineData("cnpj", "12ABC34501DE3A", "invalid_cnpj")]
    [InlineData("cnpj", "12ABC34501DE25", "invalid_cnpj")]
    [InlineData("cnpj", "12ABC34501DE36", "invalid_cnpj")]
    public void InvalidDocumentsCannotBecomeFiscalProfiles(string kind, string entered, string expected)
    {
        var error = Assert.Throws<ApiException>(() =>
            BillingProfiles.Normalize(new("Clínica Sintética", "fiscal@clinic.example.test", kind, entered)));
        Assert.Equal(expected, error.Code);
    }
}
