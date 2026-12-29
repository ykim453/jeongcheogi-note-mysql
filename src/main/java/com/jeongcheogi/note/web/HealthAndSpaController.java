package com.jeongcheogi.note.web;

import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.ResponseBody;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Controller
public class HealthAndSpaController {

    private static final String FALLBACK_HTML = """
        <!doctype html>
        <html lang="ko">
        <head><meta charset="utf-8"><title>정처기 오답노트</title></head>
        <body><div id="root">정처기 오답노트 프론트엔드 빌드가 필요합니다.</div></body>
        </html>
        """;

    @RequestMapping(value = "/healthz", method = {RequestMethod.GET, RequestMethod.HEAD})
    @ResponseBody
    public ResponseEntity<String> healthz() {
        return ResponseEntity.ok()
            .cacheControl(CacheControl.noStore())
            .contentType(new MediaType("text", "plain", StandardCharsets.UTF_8))
            .body("ok");
    }

    @GetMapping(value = {"/", "/practice", "/review", "/library", "/insights"}, produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public ResponseEntity<byte[]> spaIndex() throws IOException {
        Resource index = new ClassPathResource("static/index.html");
        byte[] content = index.exists()
            ? index.getInputStream().readAllBytes()
            : FALLBACK_HTML.getBytes(StandardCharsets.UTF_8);
        return ResponseEntity.ok()
            .header(HttpHeaders.CACHE_CONTROL, "no-cache")
            .contentType(new MediaType("text", "html", StandardCharsets.UTF_8))
            .body(content);
    }
}
