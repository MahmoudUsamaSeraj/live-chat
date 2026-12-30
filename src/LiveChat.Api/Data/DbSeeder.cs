using LiveChat.Api.Models;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Data;

public class DbSeeder(LiveChatDbContext db, IConfiguration configuration, IPasswordHasher<AdminUser> hasher)
{
    public async Task SeedAsync()
    {
        if (!await db.Settings.AnyAsync())
        {
            db.Settings.Add(new ChatSettings());
        }

        await SeedAdminAsync();
        await db.SaveChangesAsync();
    }

    /// <summary>Creates the admin account, or updates its password when the configured one has changed.</summary>
    private async Task SeedAdminAsync()
    {
        var username = configuration["Admin:Username"] ?? "admin";
        var password = configuration["Admin:Password"];
        var admin = await db.Admins.SingleOrDefaultAsync(a => a.Username == username);

        if (string.IsNullOrEmpty(password))
        {
            if (admin is null)
            {
                throw new InvalidOperationException(
                    "No admin password is configured. Set Admin:Password with user secrets or the Admin__Password "
                    + "environment variable (see README.md).");
            }

            return;
        }

        if (admin is null)
        {
            admin = new AdminUser { Username = username };
            db.Admins.Add(admin);
        }
        else if (hasher.VerifyHashedPassword(admin, admin.PasswordHash, password) == PasswordVerificationResult.Success)
        {
            return;
        }

        admin.PasswordHash = hasher.HashPassword(admin, password);
    }
}
