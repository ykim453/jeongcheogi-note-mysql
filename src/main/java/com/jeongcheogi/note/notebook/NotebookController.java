package com.jeongcheogi.note.notebook;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/notebook")
public class NotebookController {
    private final NotebookService notebookService;

    public NotebookController(NotebookService notebookService) {
        this.notebookService = notebookService;
    }

    @GetMapping
    public ResponseEntity<NotebookDtos.NotebookResponse> getNotebook(Authentication auth) {
        return ResponseEntity.ok(notebookService.getNotebook((String) auth.getPrincipal()));
    }

    @PutMapping
    public ResponseEntity<NotebookDtos.NotebookResponse> saveNotebook(Authentication auth,
                                                                      @RequestBody NotebookDtos.SaveRequest request) {
        NotebookDtos.NotebookResponse result = notebookService.saveNotebook((String) auth.getPrincipal(), request);
        if (!result.saved()) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(result);
        }
        return ResponseEntity.ok(result);
    }

    @PostMapping("/reset")
    public ResponseEntity<NotebookDtos.NotebookResponse> resetNotebook(Authentication auth) {
        return ResponseEntity.ok(notebookService.resetNotebook((String) auth.getPrincipal()));
    }
}
