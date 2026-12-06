using System.Text.Json.Serialization;
using Odonto.Api.Infrastructure;

namespace Odonto.Api.Billing;

public sealed record Plan(string Code, string Name, decimal MonthlyBrl, int Dentists, int Units, int Logins);
public sealed record BillingState(string Code, int DaysOverdue, bool CanOperate, bool ShowNotice)
{
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateTime? DemonstrationExpiresAt { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? AccessCoupon { get; init; }
}

public static class BillingRules
{
    public static readonly Plan Solo = new("solo", "Solo", 79m, 1, 1, 2);
    public static readonly Plan Clinic = new("clinic", "Clínica", 149m, 5, 2, 8);

    public static Plan For(string? code) => code switch
    {
        "solo" => Solo,
        "clinic" => Clinic,
        _ => throw ApiException.Invalid("invalid_plan", "Plano inválido.")
    };

    public static BillingState State(DateOnly? dueDate, DateOnly today)
    {
        if (dueDate is not { } due || today < due)
        {
            return new("active", 0, true, false);
        }

        var days = today.DayNumber - due.DayNumber;
        return new(days switch { 0 => "active", <= 7 => "grace", _ => "suspended" },
            days, days <= 7, days is 0 or 3 or 7);
    }

    public static void RequireCapacity(int active, int maximum)
    {
        if (active >= maximum)
        {
            throw ApiException.Conflict("plan_limit", "O limite do plano para este cadastro foi atingido.");
        }
    }
}
