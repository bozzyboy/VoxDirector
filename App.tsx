
import React, { useState } from 'react';
import { Sparkles, Mic2, AlertCircle, User, FileText, Activity, Layers, Settings2, Image as ImageIcon, Video, X, ChevronRight, PlayCircle, Music, Edit3, ArrowLeft } from 'lucide-react';
import { analyzeCharacterScript, generateAudioForChunks, previewVoice } from './services/geminiService';
import AudioPlayer from './components/AudioPlayer';
import { GeneratedChunk, MediaFile, VoiceId, ScriptChunk } from './types';

// Voice metadata for dropdown
const VOICES = [
  { id: VoiceId.Puck, label: "Puck (Male, Energetic)", description: "Mischievous, high-energy" },
  { id: VoiceId.Charon, label: "Charon (Male, Deep)", description: "Grave, authoritative, low-pitch" },
  { id: VoiceId.Kore, label: "Kore (Female, Gentle)", description: "Soothing, motherly, soft" },
  { id: VoiceId.Fenrir, label: "Fenrir (Male, Intense)", description: "Aggressive, wild, raw" },
  { id: VoiceId.Zephyr, label: "Zephyr (Female, Bright)", description: "Clear, professional, narrator-like" },
];

export default function App() {
  // --- States ---
  
  // Input Data
  const [characterName, setCharacterName] = useState("");
  const [characterInfo, setCharacterInfo] = useState("");
  const [voiceCharacteristics, setVoiceCharacteristics] = useState("");
  const [script, setScript] = useState("");
  const [selectedModel, setSelectedModel] = useState("gemini-2.5-flash");
  const [mediaFiles, setMediaFiles] = useState<MediaFile[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<VoiceId | "">("");

  // Workflow State: 'input' | 'review' | 'results'
  const [currentStep, setCurrentStep] = useState<'input' | 'review' | 'results'>('input');
  
  // Processing & Results
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [chunksToReview, setChunksToReview] = useState<ScriptChunk[]>([]);
  const [generatedChunks, setGeneratedChunks] = useState<GeneratedChunk[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Audio Previews
  const [previewBuffer, setPreviewBuffer] = useState<AudioBuffer | null>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);

  // --- Handlers ---

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    const newFiles: MediaFile[] = [];
    Array.from(files).forEach(file => {
        if (file.size > 20 * 1024 * 1024) {
             setError(`File ${file.name} is too large (max 20MB).`);
             return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
            const base64String = (reader.result as string).split(',')[1];
            setMediaFiles(prev => [...prev, {
                id: Math.random().toString(36).substr(2, 9),
                data: base64String,
                mimeType: file.type,
                name: file.name
            }]);
            setError(null);
        };
        reader.readAsDataURL(file);
    });
  };

  const removeFile = (id: string) => {
      setMediaFiles(prev => prev.filter(f => f.id !== id));
  };

  const handleVoicePreview = async (voiceId: VoiceId) => {
      if (isProcessing) return;
      try {
          setIsProcessing(true);
          setStatusMessage("Loading preview...");
          const buffer = await previewVoice(voiceId);
          setPreviewBuffer(buffer);
          setIsPreviewPlaying(true);
      } catch (e) {
          setError("Could not preview voice.");
      } finally {
          setIsProcessing(false);
          setStatusMessage("");
      }
  };

  // Stage 1: Analyze
  const handleAnalyze = async () => {
    if (!characterName || !script) {
      setError("Please provide at least a Character Name and a Screenplay.");
      return;
    }
    if (!selectedVoice) {
      setError("Please select a target voice.");
      return;
    }
    
    setError(null);
    setIsProcessing(true);
    setStatusMessage(`Analyzing context with ${selectedModel === "gemini-3-pro-preview" ? "Gemini 3.0 Pro" : "Gemini 2.5 Flash"}...`);

    try {
      const analysis = await analyzeCharacterScript(
          characterName, 
          characterInfo, 
          voiceCharacteristics, 
          script, 
          selectedModel,
          mediaFiles,
          selectedVoice as VoiceId
      );
      
      if (analysis.chunks.length === 0) {
        throw new Error(`Could not find any lines for character "${characterName}" in the script.`);
      }

      setChunksToReview(analysis.chunks);
      setCurrentStep('review');
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Analysis failed.");
    } finally {
      setIsProcessing(false);
      setStatusMessage("");
    }
  };

  // Stage 2: Generate Audio
  const handleGenerateAudio = async () => {
      setError(null);
      setIsProcessing(true);
      setStatusMessage(`Directing ${chunksToReview.length} scenes...`);

      try {
          const audioChunks = await generateAudioForChunks(chunksToReview);
          setGeneratedChunks(audioChunks);
          setCurrentStep('results');
      } catch (err: any) {
          setError("Failed to generate audio.");
      } finally {
          setIsProcessing(false);
          setStatusMessage("");
      }
  };

  // Update chunks during review
  const updateChunk = (index: number, field: 'text' | 'directorNote', value: string) => {
      const newChunks = [...chunksToReview];
      newChunks[index] = { ...newChunks[index], [field]: value };
      setChunksToReview(newChunks);
  };

  const handleReset = () => {
      setCurrentStep('input');
      setGeneratedChunks([]);
      setChunksToReview([]);
      setError(null);
  };

  // --- Components ---

  // Mini Player for Voice Preview
  const PreviewPlayer = () => {
      if (!previewBuffer || !isPreviewPlaying) return null;
      return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm" onClick={() => setIsPreviewPlaying(false)}>
              <div className="bg-slate-800 p-6 rounded-2xl shadow-2xl max-w-sm w-full" onClick={e => e.stopPropagation()}>
                  <h4 className="text-white font-bold mb-4 flex items-center gap-2"><Music size={20} className="text-blue-400"/> Voice Preview</h4>
                  <AudioPlayer audioBuffer={previewBuffer} onReset={() => {}} />
                  <button onClick={() => setIsPreviewPlaying(false)} className="mt-4 w-full py-2 bg-slate-700 text-slate-300 rounded-lg hover:bg-slate-600">Close</button>
              </div>
          </div>
      );
  };

  return (
    <div className="min-h-screen bg-[#0f172a] text-slate-200 selection:bg-blue-500/30 font-sans pb-20">
      <PreviewPlayer />
      
      <div className="max-w-5xl mx-auto px-6 py-12">
        {/* Header */}
        <header className="mb-10 text-center space-y-4">
          <div className="inline-flex items-center justify-center p-4 bg-gradient-to-br from-blue-500/20 to-purple-500/20 rounded-2xl mb-4 ring-1 ring-white/10 shadow-2xl">
            <Mic2 className="w-10 h-10 text-blue-400" />
          </div>
          <h1 className="text-4xl md:text-5xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 via-purple-400 to-indigo-400 tracking-tight">
            VoxDirector AI
          </h1>
          <p className="text-slate-400 text-lg max-w-2xl mx-auto leading-relaxed">
             Professional Character Voice-Over Workflow
          </p>
          
          {/* Step Indicator */}
          <div className="flex items-center justify-center gap-2 text-sm font-semibold mt-6">
              <span className={`px-3 py-1 rounded-full ${currentStep === 'input' ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-500'}`}>1. Details</span>
              <div className="w-8 h-px bg-slate-700"></div>
              <span className={`px-3 py-1 rounded-full ${currentStep === 'review' ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-500'}`}>2. Direct</span>
              <div className="w-8 h-px bg-slate-700"></div>
              <span className={`px-3 py-1 rounded-full ${currentStep === 'results' ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-500'}`}>3. Audio</span>
          </div>
        </header>

        {/* --- STEP 1: INPUT --- */}
        {currentStep === 'input' && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                <div className="bg-slate-800/40 border border-slate-700/50 rounded-3xl p-6 md:p-8 backdrop-blur-xl shadow-xl space-y-8">
                
                {/* Global Config */}
                <div className="bg-slate-900/60 rounded-xl p-4 border border-slate-700 flex flex-col xl:flex-row gap-4 items-start xl:items-center justify-between">
                    <div className="flex flex-wrap items-center gap-4 w-full xl:w-auto">
                        <div className="flex items-center gap-2">
                            <Settings2 className="text-blue-400" size={18} />
                            <select 
                                value={selectedModel}
                                onChange={(e) => setSelectedModel(e.target.value)}
                                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white outline-none focus:ring-2 focus:ring-blue-500"
                            >
                                <option value="gemini-2.5-flash">Gemini 2.5 Flash (Fast)</option>
                                <option value="gemini-3-pro-preview">Gemini 3.0 Pro (High Reasoning)</option>
                            </select>
                        </div>
                        
                        <div className="flex items-center gap-2">
                            <User className="text-purple-400" size={18} />
                            <select 
                                value={selectedVoice}
                                onChange={(e) => setSelectedVoice(e.target.value as VoiceId)}
                                className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm text-white outline-none focus:ring-2 focus:ring-purple-500 min-w-[200px]"
                            >
                                <option value="">Select Character Voice...</option>
                                {VOICES.map(v => (
                                    <option key={v.id} value={v.id}>{v.label}</option>
                                ))}
                            </select>
                            {selectedVoice && (
                                <button 
                                    onClick={() => handleVoicePreview(selectedVoice as VoiceId)}
                                    className="p-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-blue-300 transition-colors"
                                    title="Preview Voice"
                                >
                                    <PlayCircle size={18} />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="w-full xl:w-auto flex flex-col items-end gap-2">
                         <div className="flex gap-2 w-full xl:w-auto">
                            <input 
                                type="file" 
                                id="media-upload" 
                                multiple
                                accept="image/*,video/*" 
                                onChange={handleFileUpload}
                                className="hidden"
                            />
                            <label 
                                htmlFor="media-upload" 
                                className="flex-1 xl:flex-none flex items-center justify-center gap-2 cursor-pointer bg-slate-800 hover:bg-slate-700 border border-slate-600 border-dashed rounded-lg px-4 py-2 text-sm transition-colors text-slate-300 whitespace-nowrap"
                            >
                                <ImageIcon size={16} /> <Video size={16} />
                                <span>Add Context Files</span>
                            </label>
                         </div>
                         
                         {/* File List */}
                         {mediaFiles.length > 0 && (
                             <div className="flex flex-wrap gap-2 justify-end w-full">
                                 {mediaFiles.map(file => (
                                     <div key={file.id} className="flex items-center gap-2 bg-blue-500/10 border border-blue-500/30 rounded px-2 py-1 text-xs">
                                         <span className="text-blue-200 truncate max-w-[100px]">{file.name}</span>
                                         <button onClick={() => removeFile(file.id)} className="text-slate-400 hover:text-red-400"><X size={12}/></button>
                                     </div>
                                 ))}
                             </div>
                         )}
                    </div>
                </div>

                <div className="grid md:grid-cols-2 gap-8">
                    {/* Character Details */}
                    <div className="space-y-6">
                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-slate-400 uppercase">Character Name</label>
                            <input
                                type="text"
                                value={characterName}
                                onChange={(e) => setCharacterName(e.target.value)}
                                className="w-full bg-slate-900/80 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 focus:ring-2 focus:ring-blue-500 outline-none transition-all placeholder:text-slate-600"
                                placeholder="e.g. Detective Miller"
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-slate-400 uppercase">Character Info</label>
                            <textarea
                                value={characterInfo}
                                onChange={(e) => setCharacterInfo(e.target.value)}
                                className="w-full h-24 bg-slate-900/80 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 focus:ring-2 focus:ring-blue-500 outline-none transition-all placeholder:text-slate-600 resize-none text-sm"
                                placeholder="Backstory, personality, mood..."
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-xs font-semibold text-slate-400 uppercase">Voice Characteristics</label>
                            <textarea
                                value={voiceCharacteristics}
                                onChange={(e) => setVoiceCharacteristics(e.target.value)}
                                className="w-full h-24 bg-slate-900/80 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 focus:ring-2 focus:ring-blue-500 outline-none transition-all placeholder:text-slate-600 resize-none text-sm"
                                placeholder="Specific delivery instructions (e.g. raspy, slow pace)..."
                            />
                        </div>
                    </div>

                    {/* Script */}
                    <div className="space-y-2 flex flex-col">
                        <label className="text-xs font-semibold text-slate-400 uppercase">Screenplay</label>
                        <textarea
                            value={script}
                            onChange={(e) => setScript(e.target.value)}
                            placeholder="Paste your scene here..."
                            className="w-full flex-1 min-h-[350px] bg-slate-900/80 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 focus:ring-2 focus:ring-purple-500 outline-none transition-all placeholder:text-slate-600 font-mono text-sm leading-relaxed"
                        />
                    </div>
                </div>

                {/* Primary Action */}
                <div className="flex justify-center pt-6">
                    <button
                        onClick={handleAnalyze}
                        disabled={isProcessing}
                        className="flex items-center gap-3 px-8 py-4 bg-blue-600 hover:bg-blue-500 rounded-full font-bold text-white shadow-lg transition-all hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {isProcessing ? <div className="animate-spin w-5 h-5 border-2 border-white/30 border-t-white rounded-full"/> : <Sparkles size={20}/>}
                        {isProcessing ? statusMessage : "Analyze & Plan Direction"}
                    </button>
                </div>
                
                {error && (
                    <div className="bg-red-500/10 border border-red-500/20 text-red-300 p-4 rounded-xl flex items-center gap-3">
                        <AlertCircle className="w-5 h-5 shrink-0" />
                        <p>{error}</p>
                    </div>
                )}
                </div>
            </div>
        )}

        {/* --- STEP 2: REVIEW & EDIT --- */}
        {currentStep === 'review' && (
            <div className="animate-in fade-in slide-in-from-right-8 duration-500 space-y-8">
                 <div className="flex items-center justify-between">
                     <button onClick={handleReset} className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors">
                         <ArrowLeft size={20} /> Back to Edit
                     </button>
                     <h2 className="text-2xl font-bold">Review & Edit Direction</h2>
                     <div className="w-24"></div> {/* Spacer */}
                 </div>

                 <div className="grid gap-6">
                    {chunksToReview.map((chunk, idx) => (
                        <div key={idx} className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-xl relative overflow-hidden group">
                             <div className="absolute top-0 left-0 w-1 h-full bg-blue-500" />
                             <div className="mb-4 flex items-center justify-between">
                                 <span className="text-xs font-bold uppercase tracking-wider text-blue-300 bg-blue-500/10 px-2 py-1 rounded">
                                     Chunk #{chunk.id} • {chunk.voiceId}
                                 </span>
                                 <Edit3 size={16} className="text-slate-500 group-hover:text-blue-400 transition-colors" />
                             </div>

                             <div className="grid md:grid-cols-2 gap-6">
                                 <div className="space-y-2">
                                     <label className="text-xs font-semibold text-slate-500 uppercase">Lines (Text to Speak)</label>
                                     <textarea 
                                         value={chunk.text}
                                         onChange={(e) => updateChunk(idx, 'text', e.target.value)}
                                         className="w-full h-32 bg-slate-900 border border-slate-700 rounded-lg p-3 text-slate-200 focus:ring-2 focus:ring-blue-500 outline-none font-serif text-lg leading-relaxed"
                                     />
                                 </div>
                                 <div className="space-y-2">
                                     <label className="text-xs font-semibold text-slate-500 uppercase flex items-center gap-2">
                                         <Activity size={12}/> AI Director's Note
                                     </label>
                                     <textarea 
                                         value={chunk.directorNote}
                                         onChange={(e) => updateChunk(idx, 'directorNote', e.target.value)}
                                         className="w-full h-32 bg-slate-900 border border-slate-700 rounded-lg p-3 text-indigo-300 focus:ring-2 focus:ring-indigo-500 outline-none text-sm italic"
                                     />
                                 </div>
                             </div>
                        </div>
                    ))}
                 </div>

                 <div className="flex justify-center pt-6 pb-20">
                    <button
                        onClick={handleGenerateAudio}
                        disabled={isProcessing}
                        className="flex items-center gap-3 px-10 py-4 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 rounded-full font-bold text-white shadow-xl shadow-purple-900/40 hover:scale-105 transition-all"
                    >
                         {isProcessing ? <div className="animate-spin w-5 h-5 border-2 border-white/30 border-t-white rounded-full"/> : <Sparkles size={20}/>}
                         {isProcessing ? statusMessage : "Generate Audio"}
                    </button>
                 </div>
            </div>
        )}

        {/* --- STEP 3: RESULTS --- */}
        {currentStep === 'results' && (
            <div className="animate-in fade-in slide-in-from-right-8 duration-500 space-y-8 pb-20">
                <div className="flex items-center justify-between border-b border-slate-700 pb-6">
                     <div className="flex items-center gap-4">
                        <button onClick={() => setCurrentStep('review')} className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors">
                            <ArrowLeft size={20} /> Back
                        </button>
                        <h2 className="text-2xl font-bold flex items-center gap-2">
                            <Layers className="text-green-400"/> Final Takes
                        </h2>
                     </div>
                     <button onClick={handleReset} className="text-sm bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-lg text-slate-300 transition-colors">
                         Start New Project
                     </button>
                </div>

                <div className="grid gap-10">
                    {generatedChunks.map((chunk, index) => (
                        <div key={index} className="bg-slate-800/60 border border-slate-700 rounded-3xl p-8 shadow-2xl relative overflow-hidden">
                             <div className="grid lg:grid-cols-3 gap-8 items-center">
                                 <div className="lg:col-span-2 space-y-4">
                                     <div className="flex items-center gap-3 mb-2">
                                         <span className="w-8 h-8 flex items-center justify-center rounded-full bg-blue-500 text-white font-bold text-sm">
                                             {index + 1}
                                         </span>
                                         <span className="text-slate-400 font-mono text-sm uppercase">Voice: {chunk.voiceId}</span>
                                     </div>
                                     <p className="text-2xl text-white font-serif leading-relaxed">"{chunk.text}"</p>
                                     <p className="text-slate-400 text-sm italic border-l-2 border-indigo-500 pl-4 py-1">
                                         Note: {chunk.directorNote}
                                     </p>
                                 </div>
                                 <div className="lg:col-span-1">
                                     <AudioPlayer 
                                         audioBuffer={chunk.audioBuffer} 
                                         onReset={() => {}} 
                                         fileName={`${characterName}_Take_${index + 1}.wav`}
                                     />
                                 </div>
                             </div>
                        </div>
                    ))}
                </div>
            </div>
        )}

      </div>
    </div>
  );
}
