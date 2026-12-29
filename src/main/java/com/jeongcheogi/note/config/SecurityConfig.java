package com.jeongcheogi.note.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http, AppProperties props,
                                                   SecurityContextRepository securityContextRepository) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .securityContext(sc -> sc.securityContextRepository(securityContextRepository))
            .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED))
            .headers(headers -> headers
                .contentTypeOptions(c -> {})
                .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                .frameOptions(f -> f.sameOrigin())
                .contentSecurityPolicy(csp -> csp.policyDirectives(
                    "default-src 'self'; " +
                    "connect-src 'self'; " +
                    "script-src 'self'; " +
                    "style-src 'self' 'unsafe-inline'; " +
                    "img-src 'self' blob: data: https://img.comcbt.com https://img.gichulkok.com; " +
                    "frame-src 'self' blob:; " +
                    "base-uri 'none'; " +
                    "object-src 'none'; " +
                    "form-action 'self'"
                ))
            )
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/notebook", "/api/notebook/**").authenticated()
                .requestMatchers("/api/documents", "/api/documents/**").authenticated()
                .requestMatchers(HttpMethod.GET, "/healthz").permitAll()
                .requestMatchers(HttpMethod.HEAD, "/healthz").permitAll()
                .requestMatchers("/api/auth/**").permitAll()
                .requestMatchers("/api/tutor", "/api/import").permitAll()
                .requestMatchers("/api/visits", "/api/visits/**").permitAll()
                .requestMatchers("/", "/index.html", "/assets/**", "/favicon.ico", "/favicon.svg").permitAll()
                .anyRequest().permitAll()
            )
            .exceptionHandling(ex -> ex
                .authenticationEntryPoint((request, response, authException) -> {
                    response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                    response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.getWriter().write("{\"error\":\"로그인이 필요해요.\",\"code\":\"authentication_required\"}");
                })
                .accessDeniedHandler((request, response, accessDeniedException) -> {
                    response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                    response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.getWriter().write("{\"error\":\"접근 권한이 없어요.\",\"code\":\"access_denied\"}");
                })
            )
            .addFilterBefore(new SameOriginApiFilter(props), UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    static class SameOriginApiFilter extends OncePerRequestFilter {
        private final AppProperties props;

        SameOriginApiFilter(AppProperties props) {
            this.props = props;
        }

        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
            String path = request.getRequestURI();
            String method = request.getMethod();
            if (path.startsWith("/api/") && !HttpMethod.GET.matches(method) && !HttpMethod.HEAD.matches(method)) {
                String origin = request.getHeader("Origin");
                if (origin != null && !origin.isBlank()) {
                    String expected = resolveExpectedOrigin(request);
                    String configured = props.getPublicOrigin() == null ? "" : props.getPublicOrigin().replaceAll("/+$", "");
                    boolean matches = origin.equalsIgnoreCase(expected)
                        || (!configured.isEmpty() && origin.equalsIgnoreCase(configured));
                    if (!matches) {
                        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                        response.getWriter().write("{\"error\":\"이 사이트에서 다시 시도해 주세요.\",\"code\":\"invalid_origin\"}");
                        return;
                    }
                }
            }
            if (path.startsWith("/api/")) {
                response.setHeader("Cache-Control", "no-store");
            }
            filterChain.doFilter(request, response);
        }

        private String resolveExpectedOrigin(HttpServletRequest request) {
            String forwardedProto = request.getHeader("X-Forwarded-Proto");
            String scheme = (forwardedProto != null && !forwardedProto.isBlank())
                ? forwardedProto.split(",")[0].trim()
                : request.getScheme();
            String host = request.getHeader("Host");
            if (host != null && !host.isBlank()) {
                return scheme + "://" + host;
            }
            int port = request.getServerPort();
            boolean defaultPort = ("http".equalsIgnoreCase(scheme) && port == 80)
                || ("https".equalsIgnoreCase(scheme) && port == 443);
            return defaultPort ? scheme + "://" + request.getServerName()
                : scheme + "://" + request.getServerName() + ":" + port;
        }
    }
}
