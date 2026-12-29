package com.jeongcheogi.note.auth;

public final class AuthDtos {
    private AuthDtos() {}

    public record AuthRequest(String username, String password) {}
    public record UserView(String id, String username) {}
    public record AuthResponse(boolean authenticated, UserView user) {}
}
