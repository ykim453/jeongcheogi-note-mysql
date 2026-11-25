using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;

var root=Path.GetFullPath(args.FirstOrDefault() ?? ".");
var handler=new FixtureHandler();var http=new HttpClient(handler);
var cfg=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{{"GEMINI_API_KEY","fixture-secret-not-real"}}).Build();
var ai=new AiService(http,cfg,new FixtureEnvironment(root));var checks=0;
void Check(bool condition,string name){if(!condition)throw new Exception(name);checks++;Console.WriteLine("PASS "+name);}
DefaultHttpContext Context(object payload){var ctx=new DefaultHttpContext();ctx.Request.ContentType="application/json";ctx.Request.Body=new MemoryStream(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload)));return ctx;}
async Task Error(Func<Task<IResult>> action,int status,string label){try{await action();throw new Exception("Missing error: "+label);}catch(ApiError e){Check(e.Status==status && !e.Message.Contains("fixture-secret"),label);}}
var question=new {subject="소프트웨어 설계",stem="테스트 문항",options=new[]{"가","나","다","라"},selected=2,answer=(int?)null};
handler.Response=new JsonObject { ["candidates"]=new JsonArray(new JsonObject { ["content"]=new JsonObject { ["parts"]=new JsonArray(new JsonObject { ["thought"]=true,["text"]="private thought" },new JsonObject { ["text"]="힌트입니다." }) } }) }.ToJsonString();
var result=await ai.Tutor(Context(new {question,message="힌트만 알려줘",history=new[]{new{role="assistant",text="이전 답변"}}}));
var answer=JsonSerializer.Serialize(((IValueHttpResult)result).Value);
Check(answer.Contains("\\uD78C\\uD2B8") && !answer.Contains("private thought"),"Tutor response excludes thought content");
Check(handler.RequestKey=="fixture-secret-not-real" && !handler.RequestUrl.Contains("fixture-secret"),"API secret is sent only in provider header");
Check(handler.RequestBody!["contents"]!.AsArray().Count==3,"Question context and chat history preserved");
var firstText=handler.RequestBody["contents"]![0]!["parts"]![0]!["text"]!.GetValue<string>();
Check(JsonNode.Parse(firstText[(firstText.IndexOf('\n')+1)..])!["채점한_경우의_정답_번호"] is null,"Ungraded context has no answer number");
handler.Status=HttpStatusCode.TooManyRequests;
await Error(()=>ai.Tutor(Context(new{question,message="힌트"})),429,"Quota failure does not disclose provider details");
handler.Status=HttpStatusCode.OK;
var png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1cAAAAASUVORK5CYII=";
var extracted=new {title="테스트",notice="",questions=new[]{new{number=1,page=1,subject="소프트웨어 설계",stem="코드\n  공백 유지",options=new[]{"가","나","다","라"},answer=0,explanation="",warning="정답 없음",needsVisual=false}}};
string Provider(string finish) => JsonSerializer.Serialize(new {candidates=new[]{new{finishReason=finish,content=new{parts=new[]{new{text=JsonSerializer.Serialize(extracted)}}}}}});
handler.Response=Provider("STOP");
var imported=await ai.Extract(Context(new{mimeType="image/png",data=png}));
var value=JsonSerializer.SerializeToNode(((IValueHttpResult)imported).Value)!;
Check(value["questions"]![0]!["answer"]!.GetValue<int>()==0,"Missing original answer stays unconfirmed");
Check(value["questions"]![0]!["stem"]!.GetValue<string>().Contains("\n  "),"Document code indentation preserved");
handler.Response=Provider("MAX_TOKENS");
await Error(()=>ai.Extract(Context(new{mimeType="image/png",data=png})),422,"Truncated import rejected");
var calls=handler.Calls;
await Error(()=>ai.Extract(Context(new{mimeType="application/pdf",data=png,startPage=1,endPage=9})),400,"Mismatched file signature rejected");
Check(handler.Calls==calls,"Invalid file does not call provider");
var noKey=new AiService(http,new ConfigurationBuilder().Build(),new FixtureEnvironment(root));
await Error(()=>noKey.Tutor(Context(new{question,message="힌트"})),503,"No API key never falls back to another provider");
Console.WriteLine($"Completed {checks} AI checks.");

sealed class FixtureHandler:HttpMessageHandler {
    public string Response="{}";public HttpStatusCode Status=HttpStatusCode.OK;public int Calls;public string RequestKey="",RequestUrl="";public JsonNode? RequestBody;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct){Calls++;RequestKey=request.Headers.GetValues("x-goog-api-key").Single();RequestUrl=request.RequestUri!.ToString();RequestBody=JsonNode.Parse(await request.Content!.ReadAsStringAsync(ct));return new HttpResponseMessage(Status){Content=new StringContent(Response,Encoding.UTF8,"application/json")};}
}
sealed class FixtureEnvironment(string root):IWebHostEnvironment {
    public string ApplicationName{get;set;}="Test";public string EnvironmentName{get;set;}="Development";public string ContentRootPath{get;set;}=root;public IFileProvider ContentRootFileProvider{get;set;}=new NullFileProvider();public string WebRootPath{get;set;}=root;public IFileProvider WebRootFileProvider{get;set;}=new NullFileProvider();
}
