package com.jeongcheogi.note;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@TestPropertySource(locations = "classpath:application-test.properties")
class JeongcheogiNoteIntegrationTest {

    @Autowired
    private WebApplicationContext wac;

    @Autowired
    private ObjectMapper objectMapper;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(wac)
            .apply(springSecurity())
            .build();
    }

    @Test
    void healthAndSpaRootWork() throws Exception {
        mockMvc.perform(get("/healthz"))
            .andExpect(status().isOk())
            .andExpect(content().string("ok"));

        mockMvc.perform(head("/healthz"))
            .andExpect(status().isOk());

        mockMvc.perform(get("/"))
            .andExpect(status().isOk())
            .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_HTML));
    }

    @Test
    void authRegisterLoginLogoutAndProtectedRoutes() throws Exception {
        String username = "User_" + UUID.randomUUID().toString().substring(0, 8);

        // Unauthenticated requests
        mockMvc.perform(get("/api/auth/me"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.authenticated").value(false));

        mockMvc.perform(get("/api/notebook"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("authentication_required"));

        // Register (normalized lowercase)
        MvcResult reg = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"  " + username + "  \",\"password\":\"pw1234\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.authenticated").value(true))
            .andExpect(jsonPath("$.user.username").value(username.toLowerCase()))
            .andReturn();

        MockHttpSession session = (MockHttpSession) reg.getRequest().getSession(false);
        assertThat(session).isNotNull();

        // Duplicate username rejected (case-insensitive)
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username.toLowerCase() + "\",\"password\":\"other\"}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("user_already_exists"));

        // Session works on /me
        mockMvc.perform(get("/api/auth/me").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.authenticated").value(true))
            .andExpect(jsonPath("$.user.username").value(username.toLowerCase()));

        // Logout invalidates session
        mockMvc.perform(post("/api/auth/logout").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.authenticated").value(false));

        // Wrong password rejected
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username + "\",\"password\":\"wrong\"}"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("invalid_credentials"));

        // Valid login works
        MvcResult login = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username.toUpperCase() + "\",\"password\":\"pw1234\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.authenticated").value(true))
            .andReturn();

        MockHttpSession loginSession = (MockHttpSession) login.getRequest().getSession(false);
        mockMvc.perform(get("/api/notebook").session(loginSession))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.revision").value(0));
    }

    @Test
    void notebookSaveCasConflictAndReset() throws Exception {
        MockHttpSession session = registerUser("nb_" + UUID.randomUUID().toString().substring(0, 8), "secret");

        MvcResult initialRes = mockMvc.perform(get("/api/notebook").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.revision").value(0))
            .andReturn();
        JsonNode initial = objectMapper.readTree(initialRes.getResponse().getContentAsString());
        String initialGeneration = initial.get("generation").asString();
        assertThat(initialGeneration).isNotBlank();

        // Save revision 0 -> 1
        String saveBody = """
            {
              "expectedRevision": 0,
              "payload": {
                "bank": { "2022-01:1": { "id": "2022-01:1", "stem": "테스트 문제" } },
                "records": { "2022-01:1": { "review": "pending", "memo": "핵심 정리" } },
                "studyHistory": {}
              }
            }
            """;
        mockMvc.perform(put("/api/notebook").session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(saveBody))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.saved").value(true))
            .andExpect(jsonPath("$.revision").value(1))
            .andExpect(jsonPath("$.payload.records['2022-01:1'].memo").value("핵심 정리"));

        // Stale revision 0 -> 409 Conflict with latest server state
        String staleBody = """
            {
              "expectedRevision": 0,
              "payload": {
                "bank": {},
                "records": {},
                "studyHistory": {}
              }
            }
            """;
        mockMvc.perform(put("/api/notebook").session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(staleBody))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.saved").value(false))
            .andExpect(jsonPath("$.revision").value(1))
            .andExpect(jsonPath("$.payload.records['2022-01:1'].memo").value("핵심 정리"));

        // Invalid payload -> 400
        mockMvc.perform(put("/api/notebook").session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedRevision\":1,\"payload\":{\"bank\":{}}}"))
            .andExpect(status().isBadRequest());

        // Reset clears payload, increments revision, rotates generation
        MvcResult resetRes = mockMvc.perform(post("/api/notebook/reset").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.revision").value(2))
            .andExpect(jsonPath("$.payload.bank").isEmpty())
            .andReturn();
        JsonNode resetJson = objectMapper.readTree(resetRes.getResponse().getContentAsString());
        assertThat(resetJson.get("generation").asString()).isNotEqualTo(initialGeneration);
    }

    @Test
    void documentsUploadDownloadDeleteAndOwnerIsolation() throws Exception {
        MockHttpSession ownerSession = registerUser("doc_owner_" + UUID.randomUUID().toString().substring(0, 6), "pass");
        MockHttpSession otherSession = registerUser("doc_other_" + UUID.randomUUID().toString().substring(0, 6), "pass");

        byte[] pdfBytes = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF".getBytes(StandardCharsets.US_ASCII);
        MockMultipartFile validPdf = new MockMultipartFile("file", "sample.pdf", "application/pdf", pdfBytes);

        // Unauthenticated upload rejected
        mockMvc.perform(multipart("/api/documents").file(validPdf))
            .andExpect(status().isUnauthorized());

        // Invalid magic bytes rejected
        MockMultipartFile fakePdf = new MockMultipartFile("file", "fake.pdf", "application/pdf", "NOT_A_PDF".getBytes(StandardCharsets.UTF_8));
        mockMvc.perform(multipart("/api/documents").file(fakePdf).session(ownerSession))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("invalid_document"));

        // Valid upload succeeds
        MvcResult uploaded = mockMvc.perform(multipart("/api/documents")
                .file(validPdf)
                .param("id", "file-test-1-2")
                .session(ownerSession))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.clientKey").value("file-test-1-2"))
            .andExpect(jsonPath("$.contentType").value("application/pdf"))
            .andReturn();

        String docId = objectMapper.readTree(uploaded.getResponse().getContentAsString()).get("id").asString();

        // Owner downloads by both id and clientKey
        mockMvc.perform(get("/api/documents/" + docId).session(ownerSession))
            .andExpect(status().isOk())
            .andExpect(content().bytes(pdfBytes));

        mockMvc.perform(get("/api/documents/file-test-1-2").session(ownerSession))
            .andExpect(status().isOk())
            .andExpect(content().bytes(pdfBytes));

        // Other user is blocked (403 Forbidden) on download and delete
        mockMvc.perform(get("/api/documents/" + docId).session(otherSession))
            .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/documents/" + docId).session(otherSession))
            .andExpect(status().isForbidden());

        // Owner deletes cleanly
        mockMvc.perform(delete("/api/documents/" + docId).session(ownerSession))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/documents/" + docId).session(ownerSession))
            .andExpect(status().isNotFound());
    }

    @Test
    void aiConfigAndValidation() throws Exception {
        mockMvc.perform(get("/api/tutor"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.enabled").value(false))
            .andExpect(jsonPath("$.provider").value("gemini"))
            .andExpect(jsonPath("$.label").value("Gemini"));

        mockMvc.perform(post("/api/tutor")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"question\":{\"stem\":\"테스트\"},\"message\":\"힌트\"}"))
            .andExpect(status().isServiceUnavailable())
            .andExpect(jsonPath("$.code").value("ai_not_configured"));

        mockMvc.perform(post("/api/import")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"mimeType\":\"application/pdf\",\"data\":\"\",\"startPage\":1,\"endPage\":1}"))
            .andExpect(status().isServiceUnavailable())
            .andExpect(jsonPath("$.code").value("ai_not_configured"));
    }

    @Test
    void visitRecordingAndProtectedReport() throws Exception {
        String visitor = UUID.randomUUID().toString();

        // Invalid site rejected
        mockMvc.perform(post("/api/visits")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"site\":\"invalid\",\"visitor\":\"" + visitor + "\"}"))
            .andExpect(status().isBadRequest());

        // Record same visitor twice today -> deduplicated to 1
        mockMvc.perform(post("/api/visits")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"site\":\"note\",\"visitor\":\"" + visitor + "\"}"))
            .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/visits")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"site\":\"note\",\"visitor\":\"" + visitor + "\"}"))
            .andExpect(status().isNoContent());

        // Wrong code -> 403
        mockMvc.perform(get("/api/visits/report").param("code", "ffffffffffffffffffffffffffffffff"))
            .andExpect(status().isForbidden());

        // Valid code -> 200 with structured site report
        MvcResult reportRes = mockMvc.perform(get("/api/visits/report")
                .param("code", "0123456789abcdef0123456789abcdef"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.today").isString())
            .andExpect(jsonPath("$.sites.length()").value(1))
            .andExpect(jsonPath("$.sites[0].site").value("note"))
            .andReturn();

        JsonNode report = objectMapper.readTree(reportRes.getResponse().getContentAsString());
        JsonNode noteSite = null;
        for (JsonNode s : report.get("sites")) {
            if ("note".equals(s.get("site").asString())) noteSite = s;
        }
        assertThat(noteSite).isNotNull();
        assertThat(noteSite.get("daily").size()).isEqualTo(30);
        assertThat(noteSite.get("periods").get(0).get("visitors").asInt()).isGreaterThanOrEqualTo(1);
    }

    private MockHttpSession registerUser(String username, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}"))
            .andExpect(status().isCreated())
            .andReturn();
        return (MockHttpSession) res.getRequest().getSession(false);
    }
}
