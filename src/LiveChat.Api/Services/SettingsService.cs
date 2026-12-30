using LiveChat.Api.Contracts;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace LiveChat.Api.Services;

public class SettingsService(LiveChatDbContext db, ChatNotifier notifier, IOptions<ChatOptions> options)
{
    public const int HighestMessageCharacters = 5000;
    public const double LowestVoiceMinutes = 0.1;
    public const double HighestVoiceMinutes = 15;

    public Task<ChatSettings> GetAsync() => db.Settings.AsNoTracking().SingleAsync();

    public async Task<VisitorLimitsDto> GetVisitorLimitsAsync() => ToLimits(await GetAsync());

    public async Task<SettingsDto> UpdateAsync(SettingsDto update)
    {
        if (update.MaxMessageCharacters is < 1 or > HighestMessageCharacters)
        {
            throw new ChatException("invalidSettings",
                $"Maximum characters must be between 1 and {HighestMessageCharacters}.");
        }

        if (update.MaxVoiceMinutes is not (>= LowestVoiceMinutes and <= HighestVoiceMinutes))
        {
            throw new ChatException("invalidSettings",
                $"Maximum recording length must be between {LowestVoiceMinutes} and {HighestVoiceMinutes} minutes.");
        }

        var settings = await db.Settings.SingleAsync();
        settings.MaxMessageCharacters = update.MaxMessageCharacters;
        settings.MaxVoiceMinutes = update.MaxVoiceMinutes;
        await db.SaveChangesAsync();

        await notifier.SettingsChangedAsync(update, ToLimits(settings));
        return update;
    }

    private VisitorLimitsDto ToLimits(ChatSettings settings) =>
        new(settings.MaxMessageCharacters, settings.MaxVoiceMinutes, options.Value.MaxFileSizeMb);
}
