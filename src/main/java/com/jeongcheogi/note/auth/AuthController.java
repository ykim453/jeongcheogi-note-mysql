package com.jeongcheogi.note.auth;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService authService;
    private final SecurityContextRepository securityContextRepository;

    public AuthController(AuthService authService, SecurityContextRepository securityContextRepository) {
        this.authService = authService;
        this.securityContextRepository = securityContextRepository;
    }

    @PostMapping("/register")
    public ResponseEntity<AuthDtos.AuthResponse> register(@RequestBody AuthDtos.AuthRequest body,
                                                          HttpServletRequest request,
                                                          HttpServletResponse response) {
        AppUser user = authService.register(body == null ? null : body.username(), body == null ? null : body.password());
        establishSession(user, request, response);
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(new AuthDtos.AuthResponse(true, new AuthDtos.UserView(user.getId(), user.getUsername())));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthDtos.AuthResponse> login(@RequestBody AuthDtos.AuthRequest body,
                                                       HttpServletRequest request,
                                                       HttpServletResponse response) {
        AppUser user = authService.authenticate(body == null ? null : body.username(), body == null ? null : body.password());
        establishSession(user, request, response);
        return ResponseEntity.ok(new AuthDtos.AuthResponse(true, new AuthDtos.UserView(user.getId(), user.getUsername())));
    }

    @PostMapping("/logout")
    public ResponseEntity<AuthDtos.AuthResponse> logout(HttpServletRequest request, HttpServletResponse response) {
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
        Cookie cookie = new Cookie("JEONGCHEOGI_SESSION", "");
        cookie.setPath("/");
        cookie.setHttpOnly(true);
        cookie.setMaxAge(0);
        response.addCookie(cookie);
        return ResponseEntity.ok(new AuthDtos.AuthResponse(false, null));
    }

    @GetMapping("/me")
    public ResponseEntity<AuthDtos.AuthResponse> me(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()
            || !(authentication.getPrincipal() instanceof String userId)
            || "anonymousUser".equals(userId)) {
            return ResponseEntity.ok(new AuthDtos.AuthResponse(false, null));
        }
        AppUser user = authService.findById(userId);
        if (user == null) {
            return ResponseEntity.ok(new AuthDtos.AuthResponse(false, null));
        }
        return ResponseEntity.ok(new AuthDtos.AuthResponse(true, new AuthDtos.UserView(user.getId(), user.getUsername())));
    }

    private void establishSession(AppUser user, HttpServletRequest request, HttpServletResponse response) {
        HttpSession existing = request.getSession(false);
        if (existing != null) {
            existing.invalidate();
        }
        request.getSession(true);
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
            user.getId(),
            null,
            List.of(new SimpleGrantedAuthority("ROLE_USER"))
        );
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(auth);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, request, response);
    }
}
