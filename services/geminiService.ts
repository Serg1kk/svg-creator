/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import { GoogleGenAI } from "@google/genai";

// Initialize the client
// CRITICAL: We use process.env.API_KEY as per strict guidelines.
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Helper to convert a File object to a GoogleGenAI Part object.
 * Handles standard images as inlineData and SVGs as text context.
 */
async function fileToPart(file: File): Promise<{ inlineData?: { data: string; mimeType: string }; text?: string }> {
  return new Promise((resolve, reject) => {
    // SVG is not supported as an image/vision input by the API (it expects raster data).
    // However, since SVG is code, we can pass it as a text part which the model can understand perfectly.
    if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve({
          text: `\n<REFERENCE_SVG_CONTENT filename="${file.name}">\n${reader.result as string}\n</REFERENCE_SVG_CONTENT>\n`
        });
      };
      reader.onerror = reject;
      reader.readAsText(file);
      return;
    }

    // For other image types (png, jpeg, webp), send as inlineData for vision processing
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = (reader.result as string).split(',')[1];
      resolve({
        inlineData: {
          data: base64String,
          mimeType: file.type,
        },
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Generates an SVG string based on the user's prompt and optional reference images.
 * Uses 'gemini-3-pro' as requested for generation.
 */
export const generateSvgFromPrompt = async (prompt: string, referenceImages: File[] = []): Promise<string> => {
  try {
    const systemPrompt = `
      You are a world-class expert in Scalable Vector Graphics (SVG) design and coding. 
      Your task is to generate a high-quality, visually stunning, and detailed SVG based on the user's description of an object or item, and any provided reference images.
      
      Guidelines:
      1.  **Output Format**: Return ONLY the raw SVG code. Do not wrap it in markdown code blocks (e.g., no \`\`\`xml). Do not add any conversational text before or after.
      2.  **Quality**: Use gradients, proper pathing, and distinct colors to create depth and visual appeal. Avoid simple stroked lines unless requested. The style should be "flat art" or "material design" unless specified otherwise.
      3.  **Technical**: 
          - Always include a \`viewBox\` attribute.
          - Ensure the SVG is self-contained (no external references).
          - Use semantic IDs or classes if helpful, but inline styles are preferred for portability.
          - Default size should be square (e.g., 512x512) unless the aspect ratio suggests otherwise.
      4.  **Reference Handling**: 
          - If raster images (PNG, JPEG) are provided, use them as visual references for shape, color, and composition.
          - If SVG code is provided as a reference, analyze its structure and style to inform your new creation.
    `;

    // Prepare content parts
    const parts: any[] = [];
    
    // Add images if present
    if (referenceImages.length > 0) {
      const imageParts = await Promise.all(referenceImages.map(fileToPart));
      parts.push(...imageParts);
    }

    // Add text prompt
    const fullPrompt = `Create an SVG representation based on these references (if any) and this description: "${prompt}"`;
    parts.push({ text: fullPrompt });

    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview', // Using preview model for best multimodal performance
      contents: { parts },
      config: {
        systemInstruction: systemPrompt,
        temperature: 0.4,
        topP: 0.95,
        topK: 40,
      },
    });

    const rawText = response.text || '';
    
    // Robust cleanup to extract just the SVG part
    const svgMatch = rawText.match(/<svg[\s\S]*?<\/svg>/i);
    
    if (svgMatch && svgMatch[0]) {
      return svgMatch[0];
    } else {
      return rawText.replace(/```xml/g, '').replace(/```svg/g, '').replace(/```/g, '').trim();
    }

  } catch (error: any) {
    console.error("Gemini API Error:", error);
    throw new Error(error.message || "Failed to generate SVG.");
  }
};