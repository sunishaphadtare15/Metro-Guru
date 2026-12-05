import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 8080;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = 'gemini-2.5-flash';

app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'metro-guru',
    geminiConfigured: Boolean(GEMINI_API_KEY),
  });
});

async function callGeminiJson(parts) {
  if (!GEMINI_API_KEY) {
    return null;
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.4,
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Gemini API error ${response.status}: ${text}`);
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Empty response from Gemini');
  }
  return JSON.parse(rawText);
}

app.post('/api/gemini/lesson', async (req, res) => {
  try {
    if (!GEMINI_API_KEY) {
      return res.status(200).json({ fallback: true });
    }

    const { classLevel, subject, language, fittedMinutes, remedialConcept } = req.body;
    const langName = language === 'mr' ? 'Marathi (मराठी)' : language === 'hi' ? 'Hindi (हिंदी)' : 'English';

    const prompt = `You are Metro-Guru, an expert Maharashtra State Board (MSBSHSE / Balbharati) tutor for Pune Metro commuters.
Generate a ride-duration-fitted micro-lesson in ${langName} for:
- Class: ${classLevel}
- Subject: ${subject}
- Ride Duration: ${fittedMinutes} minutes
${remedialConcept ? `- Remedial Focus Topic: ${remedialConcept}` : ''}

Return strictly valid JSON matching this schema:
{
  "chapterTitle": "string",
  "topicTitle": "string",
  "boardExamFocus": "string (e.g. 1M MCQ + 2M Give Reason + 3M Numerical)",
  "overview": "string (2 concise sentences)",
  "conceptCards": [
    {
      "id": "c1",
      "title": "string",
      "summary": "string",
      "formulaOrKeyPoint": "string",
      "boardTip": "string"
    }
  ],
  "audioScript": "string (30-45 second conversational audio explanation in ${langName})",
  "quiz": [
    {
      "id": "q1",
      "question": "string",
      "options": ["string", "string", "string", "string"],
      "correctIndex": 0,
      "marks": 1,
      "boardPatternTag": "1M Board MCQ",
      "explanation": "string",
      "simplerReExplanation": "string (plain-language analogy for wrong answers)",
      "conceptTag": "string"
    }
  ],
  "coachDuelDeck": [
    {
      "id": "d1",
      "question": "string (short rapid-fire question)",
      "options": ["string", "string", "string", "string"],
      "correctIndex": 0
    }
  ]
}
Provide 3 conceptCards, 3 quiz questions, and 4 coachDuelDeck questions.`;

    const parsed = await callGeminiJson([{ text: prompt }]);
    return res.json({ fallback: false, lesson: parsed });
  } catch (err) {
    console.error('Gemini lesson error:', err.message);
    return res.status(200).json({ fallback: true, error: err.message });
  }
});

app.post('/api/gemini/doubt', async (req, res) => {
  try {
    if (!GEMINI_API_KEY) {
      return res.status(200).json({ fallback: true });
    }

    const { imageBase64, mimeType, questionText, classLevel, subject, language } = req.body;
    const langName = language === 'mr' ? 'Marathi (मराठी)' : language === 'hi' ? 'Hindi (हिंदी)' : 'English';

    const parts = [
      {
        text: `You are Metro-Guru, a Maharashtra State Board (${classLevel} ${subject}) tutor.
Solve the student's textbook doubt in ${langName}. Student note: "${questionText || 'Explain this textbook problem step-by-step for MSBSHSE board exam.'}"
Return strictly valid JSON:
{
  "title": "string",
  "stepByStep": ["string", "string", "string"],
  "boardExamTip": "string",
  "finalAnswer": "string"
}`,
      },
    ];

    if (imageBase64 && mimeType) {
      parts.push({
        inlineData: {
          mimeType,
          data: imageBase64,
        },
      });
    }

    const parsed = await callGeminiJson(parts);
    return res.json({ fallback: false, doubt: parsed });
  } catch (err) {
    console.error('Gemini doubt error:', err.message);
    return res.status(200).json({ fallback: true, error: err.message });
  }
});

// Serve built Vite SPA in production
const distPath = path.join(__dirname, 'dist');
app.use(express.static(distPath));
app.get('*', (_req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Metro-Guru server listening on http://localhost:${PORT}`);
});
