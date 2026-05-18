/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { 
  FileText, 
  Upload, 
  Play, 
  RotateCcw, 
  Download, 
  Copy, 
  Check, 
  ShieldCheck, 
  Settings2,
  ChevronRight,
  ListRestart,
  Loader2,
  Captions,
  Languages,
  Scissors
} from "lucide-react";
import { motion } from "motion/react";
import React, { useState, useCallback, useMemo, useRef } from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Utility for Tailwind CSS class merging.
 */
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface SRTBlock {
  index: string;
  timestamp: string;
  text: string;
  translatedText?: string;
}

export default function App() {
  const [inputText, setInputText] = useState("");
  const [customApiKey, setCustomApiKey] = useState("");
  const [selectedModel, setSelectedModel] = useState("gemini-3-flash-preview");
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("Ready to start");
  const [blocks, setBlocks] = useState<SRTBlock[]>([]);
  const [finalSrt, setFinalSrt] = useState("");
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load from local storage on mount
  React.useEffect(() => {
    const saved = localStorage.getItem('hazel_srt_v2_cache');
    if (saved) {
      try {
        const { blocks: savedBlocks, input: savedInput } = JSON.parse(saved);
        if (savedBlocks && savedBlocks.length > 0) {
          setBlocks(savedBlocks);
          setInputText(savedInput || "");
          const completed = savedBlocks.filter((b: SRTBlock) => b.translatedText).length;
          const total = savedBlocks.length;
          setProgress(Math.round((completed / total) * 100));
          if (completed > 0 && completed < total) {
            setStatus(`Resumed: ${completed}/${total} translated.`);
          }
        }
      } catch (e) {
        console.error("Failed to load cache", e);
      }
    }
  }, []);

  // Save to local storage when blocks change
  React.useEffect(() => {
    if (blocks.length > 0) {
      localStorage.setItem('hazel_srt_v2_cache', JSON.stringify({
        blocks,
        input: inputText
      }));
    }
  }, [blocks, inputText]);

  const parseSRT = (data: string): SRTBlock[] => {
    const normalized = data.replace(/\r\n/g, "\n").trim();
    if (!normalized) return [];
    
    // Split by blocks (usually separated by two or more newlines)
    const rawBlocks = normalized.split(/\n\s*\n/);
    
    return rawBlocks.map((block) => {
      const lines = block.split("\n").map(l => l.trim());
      if (lines.length < 3) return null;

      const index = lines[0];
      const timestamp = lines[1];
      const text = lines.slice(2).filter(l => l !== "").join("\n");
      
      if (!index || !timestamp || !text) return null;

      return { index, timestamp, text };
    }).filter((b): b is SRTBlock => b !== null);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        setInputText(content);
        const parsed = parseSRT(content);
        setBlocks(parsed);
      };
      reader.readAsText(file);
    }
  };

  const translateInChunks = async (allBlocks: SRTBlock[], resume = false) => {
    setIsProcessing(true);
    setStatus("Analyzing subtitles...");
    
    const CHUNK_SIZE = 15;
    const totalChunks = Math.ceil(allBlocks.length / CHUNK_SIZE);
    
    try {
      const updatedBlocks = [...allBlocks];

      for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, allBlocks.length);
        
        // Skip chunk if all blocks in it are already translated
        const chunk = allBlocks.slice(start, end);
        if (resume && chunk.every(b => b.translatedText)) {
          continue;
        }

        const chunkTexts = chunk.map(b => b.text);
        
        setStatus(`Translating package ${i + 1} of ${totalChunks}...`);
        
        const response = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            texts: chunkTexts, 
            customKey: customApiKey,
            model: selectedModel 
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || "Server error during translation");
        }

        const { translatedTexts } = await response.json();
        
        translatedTexts.forEach((text: string, idx: number) => {
          if (updatedBlocks[start + idx]) {
            updatedBlocks[start + idx].translatedText = text;
          }
        });

        setBlocks([...updatedBlocks]);
        setProgress(Math.round(((i + 1) / totalChunks) * 100));
      }

      setStatus("Polishing final output...");
      const finalResult = updatedBlocks.map(b => 
        `${b.index}\n${b.timestamp}\n${b.translatedText || b.text}\n`
      ).join("\n");
      
      setFinalSrt(finalResult);
      setStatus("Complete");
    } catch (err: any) {
      console.error(err);
      setStatus("Error: " + (err.message || "Translation failed"));
    } finally {
      setIsProcessing(false);
    }
  };

  const startTranslation = (resume = false) => {
    if (!inputText.trim() && !resume) return;
    const currentBlocks = blocks.length ? blocks : parseSRT(inputText);
    if (!currentBlocks.length) {
      setStatus("Error: No valid SRT blocks found.");
      return;
    }
    if (!blocks.length) setBlocks(currentBlocks);
    translateInChunks(currentBlocks, resume);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(finalSrt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([finalSrt], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Hazel_Translated.srt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const extractedText = useMemo(() => blocks.map(b => b.text).join("\n\n"), [blocks]);
  const translatedTextPreview = useMemo(() => blocks.map(b => b.translatedText || "---").join("\n\n"), [blocks]);

  return (
    <div className="min-h-screen flex flex-col font-sans text-hazel-text selection:bg-hazel-primary/10">
      {/* Header */}
      <header className="bg-hazel-panel border-b border-hazel-border sticky top-0 z-50 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-hazel-primary rounded-xl flex items-center justify-center text-hazel-bg shadow-lg shadow-hazel-primary/20">
              <Captions className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">Hazel SRT File</h1>
              <p className="text-[10px] uppercase font-bold tracking-widest text-hazel-primary">Smart AI Subtitle Translator (Pro)</p>
            </div>
          </div>
          
          <div className="hidden md:flex items-center gap-4 bg-hazel-bg/50 px-4 py-2 rounded-full border border-hazel-border">
            <div className="flex items-center gap-2 text-xs font-semibold text-hazel-secondary">
              <ShieldCheck className="w-4 h-4 text-hazel-success" />
              <span>System Encryption Active</span>
            </div>
            <div className="w-px h-4 bg-hazel-border" />
            <div className="flex items-center gap-2 text-xs font-semibold text-hazel-secondary cursor-pointer hover:text-hazel-primary transition-colors">
              <Settings2 className="w-4 h-4" />
              <span>Translation Settings</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 md:p-10 space-y-8">
        
        {/* Top Controls: API Key, Model & File Upload */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Config Box */}
          <div className="pro-card p-5 space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-hazel-primary" />
                <label className="text-xs font-bold uppercase tracking-wider text-hazel-secondary">Gemini API Access</label>
              </div>
              <input 
                type="password"
                placeholder="System Default Active"
                className="pro-input"
                value={customApiKey}
                onChange={(e) => setCustomApiKey(e.target.value)}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-hazel-primary" />
                <label className="text-xs font-bold uppercase tracking-wider text-hazel-secondary">Select AI Model</label>
              </div>
              <select 
                className="pro-input appearance-none bg-hazel-box"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
              >
                <option value="gemini-3-flash-preview">Gemini 3 Flash (Fast)</option>
                <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
                <option value="gemini-1.5-pro">Gemini 1.5 Pro (Elite)</option>
                <option value="gemini-1.5-flash">Gemini 1.5 Flash</option>
              </select>
            </div>
            
            <p className="text-[10px] text-hazel-secondary/60 font-medium italic">Elite models are better for complex slang.</p>
          </div>

          {/* File Upload Box */}
          <div className="lg:col-span-2 pro-card p-5 flex flex-col md:flex-row items-center gap-6">
            <div 
              onClick={() => fileInputRef.current?.click()}
              className="w-full md:w-64 border-2 border-dashed border-hazel-border rounded-xl p-4 flex flex-col items-center justify-center gap-3 cursor-pointer hover:border-hazel-primary/50 hover:bg-hazel-primary/[0.02] transition-all group"
            >
              <Upload className="w-6 h-6 text-hazel-secondary group-hover:text-hazel-primary group-hover:scale-110 transition-transform" />
              <div className="text-center">
                <span className="text-xs font-bold text-hazel-primary block">Upload .SRT File</span>
                <span className="text-[10px] text-hazel-secondary font-medium">Drag & drop or browse</span>
              </div>
              <input 
                ref={fileInputRef}
                type="file" 
                accept=".srt" 
                className="hidden" 
                onChange={handleFileUpload} 
              />
            </div>
            
            <div className="flex-1 w-full space-y-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-hazel-secondary" />
                <label className="text-xs font-bold uppercase tracking-wider text-hazel-secondary">Source Script Input</label>
              </div>
              <textarea 
                className="pro-input min-h-[80px] resize-none font-mono text-[11px]"
                placeholder="ဒီနေရာမှာ SRT စာသားတွေကို Paste ချပါ..."
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Translation Execution Controls */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-4">
            <button 
              onClick={() => startTranslation(false)}
              disabled={isProcessing || !inputText.trim()}
              className={cn(
                "btn-pro shadow-lg transition-all flex-1 py-4 font-bold uppercase tracking-widest",
                "bg-hazel-primary text-hazel-bg hover:scale-[1.01] hover:brightness-110 shadow-hazel-primary/20"
              )}
            >
              {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
              {isProcessing ? "Translating Database..." : (blocks.length > 0 ? "Restart Translation" : "Start Translation ↵")}
            </button>

            {blocks.some(b => b.translatedText) && progress < 100 && !isProcessing && (
              <button 
                onClick={() => startTranslation(true)}
                className="btn-pro bg-hazel-success text-white py-4 px-8 font-bold uppercase tracking-widest shadow-lg shadow-hazel-success/20"
              >
                <ListRestart className="w-4 h-4" />
                Resume ({progress}%)
              </button>
            )}
            
            <button 
              className="btn-pro bg-hazel-panel border border-hazel-border text-hazel-secondary hover:bg-hazel-border/30"
              onClick={() => {
                if (confirm("Clear all progress? This will reset the workspace cache.")) {
                  setInputText("");
                  setBlocks([]);
                  setFinalSrt("");
                  setProgress(0);
                  setStatus("Ready to start");
                  localStorage.removeItem('hazel_srt_v2_cache');
                }
              }}
            >
              <RotateCcw className="w-4 h-4" />
              Reset Workspace
            </button>
          </div>

          {/* Progress Container */}
          <div className="pro-card p-6 bg-hazel-box/50">
            <div className="flex justify-between mb-2">
              <div className="flex items-center gap-2">
                {isProcessing && <div className="w-2 h-2 bg-hazel-primary rounded-full animate-pulse" />}
                <span className="text-xs font-bold text-hazel-secondary italic">{status}</span>
              </div>
              <span className="text-xs font-mono font-bold text-hazel-primary">{progress}%</span>
            </div>
            <div className="h-2 w-full bg-hazel-bg rounded-full overflow-hidden">
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
                className="h-full bg-hazel-primary shadow-[0_0_10px_rgba(212,175,55,0.5)]"
              />
            </div>
          </div>
        </div>

        {/* Preview Section: Extracted & Translated */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Extracted Card */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 px-2">
              <Scissors className="w-4 h-4 text-hazel-secondary" />
              <label className="text-xs font-bold uppercase tracking-wider text-hazel-secondary">Source Extraction</label>
            </div>
            <div className="pro-card h-[300px] flex flex-col">
              <textarea 
                readOnly
                className="flex-1 w-full p-6 font-mono text-[11px] leading-relaxed resize-none outline-none bg-hazel-box/30 text-hazel-text/70"
                placeholder="မူရင်းစာသားများကို အချိန်ဖြုတ်၍ ဤနေရာတွင် မြင်ရပါမည်..."
                value={extractedText}
              />
              <div className="px-4 py-2 bg-hazel-bg border-t border-hazel-border flex justify-between items-center">
                <span className="text-[9px] font-bold text-hazel-secondary uppercase tracking-widest">{blocks.length} Blocks Indexed</span>
                <div className="flex gap-2">
                   <div className="w-1.5 h-1.5 bg-hazel-border rounded-full" />
                   <div className="w-1.5 h-1.5 bg-hazel-border rounded-full" />
                </div>
              </div>
            </div>
          </div>

          {/* Translated Card */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 px-2">
              <Languages className="w-4 h-4 text-hazel-primary" />
              <label className="text-xs font-bold uppercase tracking-wider text-hazel-primary">AI Translated Burmese</label>
            </div>
            <div className="pro-card h-[300px] flex flex-col border-hazel-primary/20 shadow-xl shadow-hazel-primary/5">
              <textarea 
                readOnly
                className="flex-1 w-full p-6 font-sans text-xs leading-relaxed resize-none outline-none bg-hazel-box/50 text-hazel-text"
                placeholder="AI မှ ဘာသာပြန်ပေးသော စာသားများ ဤနေရာတွင် ပေါ်လာပါမည်..."
                value={translatedTextPreview}
              />
              <div className="px-4 py-2 bg-hazel-primary/5 border-t border-hazel-primary/10 flex justify-between items-center">
                <span className="text-[9px] font-bold text-hazel-primary uppercase tracking-widest">Hazel Core Matrix Active</span>
                <ChevronRight className="w-3 h-3 text-hazel-primary" />
              </div>
            </div>
          </div>
        </div>

        {/* Final Output Section */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 px-2">
            <ListRestart className="w-4 h-4 text-slate-400" />
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Re-Assembled Final SRT</label>
          </div>
          <div className="pro-card bg-hazel-text">
            <textarea 
              readOnly
              className="w-full min-h-[400px] p-8 font-mono text-[11px] leading-relaxed resize-none outline-none bg-transparent text-slate-300"
              placeholder="အချိန် (Timestamps) များနှင့် မြန်မာစာသား ပြန်လည်ပေါင်းစပ်ထားသော အပြီးသတ် SRT..."
              value={finalSrt}
            />
            <div className="p-6 border-t border-white/10 flex flex-wrap gap-4 items-center justify-between">
              <div className="flex gap-4">
                <button 
                  disabled={!finalSrt}
                  onClick={handleDownload}
                  className="btn-pro bg-hazel-success text-white hover:bg-green-700 disabled:bg-slate-700"
                >
                  <Download className="w-4 h-4" />
                  Download Complete .SRT
                </button>
                <button 
                  disabled={!finalSrt}
                  onClick={handleCopy}
                  className="btn-pro bg-white/10 text-white hover:bg-white/20 border border-white/20 disabled:opacity-30"
                >
                  {copied ? <Check className="w-4 h-4 text-hazel-success" /> : <Copy className="w-4 h-4" />}
                  {copied ? "Copied" : "Copy Content"}
                </button>
              </div>
              
              {!finalSrt && isProcessing && (
                <div className="flex items-center gap-3 text-slate-500 text-[11px] font-bold italic">
                   <Loader2 className="w-3 h-3 animate-spin" />
                   Generating re-assembled package...
                </div>
              )}
            </div>
          </div>
        </div>

      </main>

      {/* Footer */}
      <footer className="py-10 px-6 border-t border-hazel-border bg-hazel-panel mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="flex items-center gap-4">
            <Captions className="w-5 h-5 text-hazel-primary" />
            <p className="text-xs font-bold text-hazel-secondary tracking-wider">HAZEL TRANSLATION ENGINE v2.4 PRO</p>
          </div>
          <div className="flex gap-8 text-[10px] uppercase font-bold tracking-widest text-hazel-secondary/40">
            <a href="#" className="hover:text-hazel-primary transition-colors">Documentation</a>
            <a href="#" className="hover:text-hazel-primary transition-colors">Privacy Cloud</a>
            <a href="#" className="hover:text-hazel-primary transition-colors">API Console</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
