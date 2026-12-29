package com.jeongcheogi.note.auth;

import com.jeongcheogi.note.error.ApiException;
import com.jeongcheogi.note.notebook.UserNotebook;
import com.jeongcheogi.note.notebook.UserNotebookRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

@Service
public class AuthService {
    private final AppUserRepository users;
    private final UserNotebookRepository notebooks;
    private final PasswordEncoder passwordEncoder;

    public AuthService(AppUserRepository users, UserNotebookRepository notebooks, PasswordEncoder passwordEncoder) {
        this.users = users;
        this.notebooks = notebooks;
        this.passwordEncoder = passwordEncoder;
    }

    public static String normalizeUsername(String raw) {
        if (raw == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "아이디를 입력해 주세요.", "invalid_account_id");
        }
        String normalized = Normalizer.normalize(raw, Normalizer.Form.NFKC).trim().toLowerCase(Locale.ROOT);
        if (normalized.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "아이디를 입력해 주세요.", "invalid_account_id");
        }
        if (normalized.length() > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "아이디는 100자 이하로 입력해 주세요.", "invalid_account_id");
        }
        return normalized;
    }

    public static String validatePassword(String raw) {
        if (raw == null || raw.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "비밀번호를 입력해 주세요.", "empty_password");
        }
        if (raw.length() > 200) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "비밀번호가 너무 길어요.", "invalid_password");
        }
        return raw;
    }

    @Transactional
    public AppUser register(String rawUsername, String rawPassword) {
        String username = normalizeUsername(rawUsername);
        String password = validatePassword(rawPassword);
        if (users.existsByUsername(username)) {
            throw new ApiException(HttpStatus.CONFLICT, "이미 사용 중인 아이디예요.", "user_already_exists");
        }
        Instant now = Instant.now();
        String userId = UUID.randomUUID().toString();
        AppUser user = new AppUser(userId, username, passwordEncoder.encode(password), now);
        try {
            users.saveAndFlush(user);
        } catch (DataIntegrityViolationException ex) {
            throw new ApiException(HttpStatus.CONFLICT, "이미 사용 중인 아이디예요.", "user_already_exists");
        }
        notebooks.save(UserNotebook.createEmpty(userId, now));
        return user;
    }

    @Transactional(readOnly = true)
    public AppUser authenticate(String rawUsername, String rawPassword) {
        String username = normalizeUsername(rawUsername);
        String password = validatePassword(rawPassword);
        AppUser user = users.findByUsername(username)
            .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "아이디 또는 비밀번호를 확인해 주세요.", "invalid_credentials"));
        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "아이디 또는 비밀번호를 확인해 주세요.", "invalid_credentials");
        }
        return user;
    }

    @Transactional(readOnly = true)
    public AppUser findById(String userId) {
        return users.findById(userId).orElse(null);
    }
}
