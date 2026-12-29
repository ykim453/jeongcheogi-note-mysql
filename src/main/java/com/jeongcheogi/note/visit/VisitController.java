package com.jeongcheogi.note.visit;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/visits")
public class VisitController {
    private final VisitService visitService;

    public VisitController(VisitService visitService) {
        this.visitService = visitService;
    }

    @PostMapping
    public ResponseEntity<Void> record(@RequestBody VisitService.VisitRequest body) {
        visitService.recordVisit(body == null ? null : body.site(), body == null ? null : body.visitor());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/report")
    public ResponseEntity<VisitService.VisitReport> report(@RequestParam(name = "code", required = false) String code) {
        return ResponseEntity.ok(visitService.buildReport(code));
    }
}
