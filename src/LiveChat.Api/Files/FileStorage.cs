using LiveChat.Api.Services;
using Microsoft.Extensions.Options;

namespace LiveChat.Api.Files;

/// <summary>Keeps uploads on disk, outside the web root, under generated names.</summary>
public class FileStorage
{
    private readonly string _root;

    public FileStorage(IOptions<ChatOptions> options, IWebHostEnvironment environment)
    {
        _root = Path.GetFullPath(options.Value.UploadsPath, environment.ContentRootPath);
        Directory.CreateDirectory(_root);
    }

    public async Task<string> SaveAsync(byte[] content)
    {
        var name = Guid.NewGuid().ToString("N");
        await File.WriteAllBytesAsync(Path.Combine(_root, name), content);
        return name;
    }

    public string GetPath(string storedName) => Path.Combine(_root, storedName);

    public void Delete(string storedName) => File.Delete(GetPath(storedName));
}
