// Program.cs - SmartTech AI C# Client - dotnet run
using System.Net.Http.Json;
var client = new HttpClient();
var payload = new {
    messages = new[] { new { role = "user", content = "What is time?" } },
    lang = "en",
    lat = -0.0833, lon = 34.25, timezone = "Africa/Nairobi",
    userId = "guest"
};
var res = await client.PostAsJsonAsync("https://smarttech-ai.pages.dev/api/chat", payload);
var json = await res.Content.ReadAsStringAsync();
Console.WriteLine(json);
