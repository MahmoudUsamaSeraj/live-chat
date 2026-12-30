using LiveChat.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace LiveChat.Api.Data;

public class LiveChatDbContext(DbContextOptions<LiveChatDbContext> options) : DbContext(options)
{
    public DbSet<Conversation> Conversations => Set<Conversation>();
    public DbSet<Message> Messages => Set<Message>();
    public DbSet<StoredFile> Files => Set<StoredFile>();
    public DbSet<ChatSettings> Settings => Set<ChatSettings>();
    public DbSet<AdminUser> Admins => Set<AdminUser>();

    protected override void ConfigureConventions(ModelConfigurationBuilder configuration)
    {
        // The database does not store a DateTimeKind. Every time in this app is UTC, so mark it as such on read.
        configuration.Properties<DateTime>().HaveConversion<UtcDateTimeConverter>();
    }

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<Conversation>(conversation =>
        {
            conversation.Property(c => c.VisitorName).HasMaxLength(60);
            conversation.Property(c => c.TokenHash).HasMaxLength(64).IsUnicode(false);
            conversation.HasIndex(c => c.TokenHash).IsUnique();
            conversation.HasIndex(c => new { c.Status, c.ReplyDeadline });
        });

        model.Entity<Message>(message =>
        {
            message.HasIndex(m => new { m.ConversationId, m.Sender, m.ClientMessageId }).IsUnique();
            message.HasOne(m => m.File).WithOne().HasForeignKey<StoredFile>(f => f.MessageId);
        });

        model.Entity<StoredFile>(file =>
        {
            file.Property(f => f.OriginalName).HasMaxLength(255);
            file.Property(f => f.StoredName).HasMaxLength(64);
            file.Property(f => f.ContentType).HasMaxLength(100);
        });

        model.Entity<ChatSettings>().Property(s => s.Id).ValueGeneratedNever();

        model.Entity<AdminUser>(admin =>
        {
            admin.Property(a => a.Username).HasMaxLength(100);
            admin.HasIndex(a => a.Username).IsUnique();
        });
    }

    private class UtcDateTimeConverter()
        : ValueConverter<DateTime, DateTime>(value => value, value => DateTime.SpecifyKind(value, DateTimeKind.Utc));
}
