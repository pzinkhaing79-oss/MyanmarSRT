import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || "",
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });

  // API Routes
  app.post("/api/translate", async (req, res) => {
    try {
      const { texts, customKey, model: requestedModel } = req.body;
      
      const activeAi = customKey ? new GoogleGenAI({ apiKey: customKey }) : ai;
      const model = requestedModel || "gemini-3-flash-preview";
      
      const systemInstruction = `You are Hazel, a pro-grade Burmese media translator. 
      Translate SRT dialogue into natural, conversational, and rhythmic Burmese. 
      Maintain emotional weight and cultural context. 
      Input: JSON list of strings. Output: JSON list of strings in the exact same order.
      DO NOT include indices or timestamps.`;

      const response = await activeAi.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: JSON.stringify(texts) }] }],
        config: {
          systemInstruction,
          responseMimeType: "application/json",
        },
      });

      res.json({ translatedTexts: JSON.parse(response.text || "[]") });
    } catch (error: any) {
      console.error("Translation error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
