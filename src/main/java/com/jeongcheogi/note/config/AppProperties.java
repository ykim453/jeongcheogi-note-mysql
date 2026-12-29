package com.jeongcheogi.note.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public class AppProperties {
    private Documents documents = new Documents();
    private Ai ai = new Ai();
    private Visits visits = new Visits();
    private String publicOrigin = "";

    public Documents getDocuments() { return documents; }
    public void setDocuments(Documents documents) { this.documents = documents; }
    public Ai getAi() { return ai; }
    public void setAi(Ai ai) { this.ai = ai; }
    public Visits getVisits() { return visits; }
    public void setVisits(Visits visits) { this.visits = visits; }
    public String getPublicOrigin() { return publicOrigin; }
    public void setPublicOrigin(String publicOrigin) { this.publicOrigin = publicOrigin; }

    public static class Documents {
        private String dir = "./data/documents";
        public String getDir() { return dir; }
        public void setDir(String dir) { this.dir = dir; }
    }

    public static class Ai {
        private String provider = "gemini";
        private String geminiApiKey = "";
        private String geminiModel = "gemini-3.5-flash-lite";
        private String openaiApiKey = "";
        private String openaiModel = "gpt-5-mini";

        public String getProvider() { return provider; }
        public void setProvider(String provider) { this.provider = provider; }
        public String getGeminiApiKey() { return geminiApiKey; }
        public void setGeminiApiKey(String geminiApiKey) { this.geminiApiKey = geminiApiKey; }
        public String getGeminiModel() { return geminiModel; }
        public void setGeminiModel(String geminiModel) { this.geminiModel = geminiModel; }
        public String getOpenaiApiKey() { return openaiApiKey; }
        public void setOpenaiApiKey(String openaiApiKey) { this.openaiApiKey = openaiApiKey; }
        public String getOpenaiModel() { return openaiModel; }
        public void setOpenaiModel(String openaiModel) { this.openaiModel = openaiModel; }
    }

    public static class Visits {
        private String readCode = "";
        public String getReadCode() { return readCode; }
        public void setReadCode(String readCode) { this.readCode = readCode; }
    }
}
