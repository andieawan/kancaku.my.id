import React, { useState, useEffect, useRef } from "react";
import { supabase } from "../supabase";
import { 
  Send, 
  ArrowLeft, 
  Globe, 
  User, 
  MessageCircle, 
  AlertCircle, 
  ShieldAlert, 
  Mic, 
  Trash2, 
  Play, 
  Pause, 
  Volume2,
  Image as ImageIcon,
  Camera,
  Lock,
  Timer,
  X,
  Sparkles,
  HelpCircle,
  EyeOff,
  MoreVertical,
  Edit2
} from "lucide-react";
import { Message, UserProfile } from "../types";
import { cleanupOldMedia, getMedia } from '../lib/indexedDb';

// Image message parsing utility
function parseImageMessage(text: string, currentUid?: string, senderId?: string) {
  if (!text.startsWith("[image:") || !text.endsWith("]")) return null;
  const content = text.slice(7, -1); // remove "[image:" and "]"
  const parts = content.split("|");
  const base64 = parts[0];
  let timer = 10;
  let isPermanent = false;
  let openedAt: string | null = null;
  const openedUsers: Record<string, string> = {};
  const expiredUsers: string[] = [];

  for (let i = 1; i < parts.length; i++) {
    if (parts[i].startsWith("timer:")) {
      timer = parseInt(parts[i].substring(6), 10);
    } else if (parts[i].startsWith("permanent:")) {
      isPermanent = parts[i].substring(10) === 'true';
    } else if (parts[i].startsWith("opened_at:")) {
      openedAt = parts[i].substring(10);
    } else if (parts[i].startsWith("opened:")) {
      const listStr = parts[i].substring(7);
      if (listStr) {
        listStr.split(",").forEach(item => {
          const [uid, time] = item.split("=");
          if (uid && time) {
            openedUsers[uid] = time;
          }
        });
      }
    } else if (parts[i].startsWith("expired:")) {
      const listStr = parts[i].substring(8);
      if (listStr) {
        listStr.split(",").forEach(uid => {
          if (uid) {
            expiredUsers.push(uid);
          }
        });
      }
    }
  }

  // Backward compatibility for old format:
  if (openedAt && Object.keys(openedUsers).length === 0) {
    if (currentUid && senderId && currentUid !== senderId) {
      openedUsers[currentUid] = openedAt;
    } else if (senderId) {
      openedUsers[senderId] = openedAt;
    }
  }

  return { base64, timer, isPermanent, openedUsers, expiredUsers };
}

function parseVoiceMessage(text: string) {
  if (!text.startsWith("[voice:") || !text.endsWith("]")) return null;
  const content = text.slice(7, -1);
  const parts = content.split("|");
  const base64 = parts[0];
  let once = false;
  const openedUsers: Record<string, string> = {};
  const expiredUsers: string[] = [];

  for (let i = 1; i < parts.length; i++) {
    if (parts[i] === "once:true") {
      once = true;
    } else if (parts[i].startsWith("opened:")) {
      const listStr = parts[i].substring(7);
      if (listStr) {
        listStr.split(",").forEach(item => {
          const [uid, time] = item.split("=");
          if (uid && time) openedUsers[uid] = time;
        });
      }
    } else if (parts[i].startsWith("expired:")) {
      const listStr = parts[i].substring(8);
      if (listStr) {
        listStr.split(",").forEach(uid => {
          if (uid) expiredUsers.push(uid);
        });
      }
    }
  }

  return { base64, once, openedUsers, expiredUsers };
}

// Highly optimized local canvas-based image compression
const compressImage = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;
        const maxDim = 600; // Keep layout compact and database size small (around 30-80KB max)

        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/jpeg", 0.5); // 0.5 compression for super lightweight storage
          resolve(compressed);
        } else {
          reject(new Error("Canvas context is null"));
        }
      };
      img.onerror = () => reject(new Error("Failed to load image"));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
};

// Highly-polished Time-Limited Image Player (Self-destruct)
interface TimeLimitedImagePlayerProps {
  messageId: string;
  text: string;
  isSelf: boolean;
  isDarkMode: boolean;
  currentProfile: UserProfile | null;
  senderId: string;
}

import { saveMediaFromBase64 } from '../lib/indexedDb';

// ... (existing helper functions)

function TimeLimitedImagePlayer({ messageId, text, isSelf, isDarkMode, currentProfile, senderId }: TimeLimitedImagePlayerProps) {
  const [remainingTime, setRemainingTime] = useState<number | null>(null);
  const [isExpiring, setIsExpiring] = useState(false);
  const [localMedia, setLocalMedia] = useState<string | null>(null);

  const myUid = currentProfile?.uid;
  const parsed = parseImageMessage(text, myUid, senderId);
  
  if (!parsed) {
    return (
      <div className="flex items-center gap-2 p-2 text-red-400 text-xs">
        <AlertCircle size={14} />
        <span>Gagal memuat gambar</span>
      </div>
    );
  }

  const { base64, timer, isPermanent, openedUsers, expiredUsers } = parsed;
  const isExpiredForMe = myUid ? expiredUsers.includes(myUid) : false;
  const openedAtForMe = myUid ? openedUsers[myUid] : null;

  useEffect(() => {
    if (isPermanent) {
      getMedia(messageId).then(media => {
        if (media) {
           const url = URL.createObjectURL(media.blob);
           setLocalMedia(url);
        }
      });
    }
  }, [messageId, isPermanent]);

  const handleOpenImage = async () => {
    if (!myUid) return;
    if (openedAtForMe) return;
    
    // Save to IndexedDB upon opening ONLY IF PERMANENT
    if (isPermanent) {
      await saveMediaFromBase64(messageId, base64, 'image', true);
      // Also update local display
      getMedia(messageId).then(media => {
        if (media) {
           const url = URL.createObjectURL(media.blob);
           setLocalMedia(url);
        }
      });
    }

    try {
      const nowString = new Date().toISOString();
      const newOpenedUsers = { ...openedUsers, [myUid]: nowString };
      
      const openedStr = Object.entries(newOpenedUsers)
        .map(([uid, time]) => `${uid}=${time}`)
        .join(",");
        
      const expiredStr = expiredUsers.join(",");
      
      let updatedText = `[image:${base64}|timer:${timer}|opened:${openedStr}`;
      if (expiredStr) {
        updatedText += `|expired:${expiredStr}`;
      }
      updatedText += `]`;

      await supabase
        .from("messages")
        .update({ text: updatedText })
        .eq("id", messageId);
    } catch (err) {
      console.error("Error opening image:", err);
    }
  };

  const handleExpire = async () => {
    if (isExpiring || !myUid) return;
    setIsExpiring(true);
    if (expiredUsers.includes(myUid)) {
      setIsExpiring(false);
      return;
    }

    try {
      const newExpiredUsers = [...expiredUsers, myUid];
      const expiredStr = newExpiredUsers.join(",");
      
      const openedStr = Object.entries(openedUsers)
        .map(([uid, time]) => `${uid}=${time}`)
        .join(",");

      let updatedText = `[image:${base64}|timer:${timer}`;
      if (openedStr) {
        updatedText += `|opened:${openedStr}`;
      }
      updatedText += `|expired:${expiredStr}]`;

      await supabase
        .from("messages")
        .update({ text: updatedText })
        .eq("id", messageId);
    } catch (err) {
      console.error("Error setting image to expired:", err);
    } finally {
      setIsExpiring(false);
    }
  };

  useEffect(() => {
    if (isPermanent || !myUid || !openedAtForMe) {
      setRemainingTime(null);
      return;
    }

    const calculateRemaining = () => {
      if (timer === 0) return 1; // Never expire by time
      const openedTime = new Date(openedAtForMe).getTime();
      const currentTime = Date.now();
      const elapsed = Math.floor((currentTime - openedTime) / 1000);
      const remaining = Math.max(0, timer - elapsed);
      return remaining;
    };

    const initialRemaining = calculateRemaining();
    setRemainingTime(initialRemaining);

    if (initialRemaining <= 0) {
      handleExpire();
      return;
    }

    const interval = setInterval(() => {
      const rem = calculateRemaining();
      setRemainingTime(rem);
      if (rem <= 0) {
        clearInterval(interval);
        handleExpire();
      }
    }, 1000);

    return () => {
      clearInterval(interval);
      if (timer === 0 && openedAtForMe && !isExpiredForMe) {
        handleExpire();
      }
    };
  }, [openedAtForMe, timer, messageId, myUid, isExpiredForMe]);

  if (isExpiredForMe) {
    return (
      <div className="flex items-center gap-2.5 py-1 px-0.5 max-w-[260px]">
        <div className="w-8 h-8 rounded-full bg-slate-200/50 dark:bg-[#202b36] flex items-center justify-center text-slate-400 dark:text-slate-500 shrink-0">
          <EyeOff size={14} />
        </div>
        <div className="flex flex-col">
          <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
            Foto Telah Terhapus
          </span>
          <span className="text-[10px] text-kc-muted">
            Dihancurkan otomatis dari perangkat Anda
          </span>
        </div>
      </div>
    );
  }

  if (!openedAtForMe) {
    return (
      <div 
        onClick={handleOpenImage}
        className="relative group cursor-pointer overflow-hidden rounded-xl w-[220px] md:w-[260px] h-[160px] md:h-[180px] flex flex-col items-center justify-center border border-dashed border-slate-300 dark:border-kc-border transition-all hover:scale-[1.01]"
      >
        <div 
          className="absolute inset-0 bg-cover bg-center filter blur-xl opacity-30 select-none pointer-events-none"
          style={{ backgroundImage: `url(${base64})` }}
        />
        <div className="z-10 flex flex-col items-center text-center p-4 text-xs font-medium">
          <div className="w-9 h-9 rounded-full bg-[#5288c1]/10 flex items-center justify-center text-[#5288c1] mb-2 animate-bounce">
            <Lock size={16} />
          </div>
          <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
            Foto Berbatas Waktu
          </span>
          <span className="text-[9px] text-kc-muted mt-1 bg-slate-200/50 dark:bg-slate-800/50 py-0.5 px-2 rounded-full flex items-center gap-1 font-mono font-medium">
            <Timer size={8} /> {timer === 0 ? "1x Lihat" : `${timer} detik`}
          </span>
          <span className="text-[9px] text-[#5288c1] font-bold mt-2.5 group-hover:underline">
            {timer === 0 ? "Klik untuk melihat" : "Klik untuk membuka & timer mulai"}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-xl w-[220px] md:w-[260px] max-h-[300px] flex items-center justify-center border dark:border-kc-border bg-black/5 dark:bg-black/40">
      <img 
        src={localMedia || base64} 
        alt="Secret chat"
        className="w-full h-full object-cover select-none pointer-events-none"
        referrerPolicy="no-referrer"
      />
      <div className="absolute top-2 right-2 flex gap-1 z-10">
        {timer === 0 && (
          <button onClick={(e) => { e.stopPropagation(); handleExpire(); }} className="bg-red-500/80 hover:bg-red-600 backdrop-blur-md text-white font-bold text-[9px] px-2 py-0.5 rounded-full cursor-pointer flex items-center gap-1 shadow-lg transition-colors">
            <X size={10} /> Tutup
          </button>
        )}
        <div className="bg-black/60 backdrop-blur-md text-white font-bold font-mono text-[10px] px-2 py-0.5 rounded-full flex items-center gap-1 shadow-lg select-none">
          {timer === 0 ? (
             <EyeOff size={10} className="text-amber-400" />
          ) : (
             <Timer size={10} className="text-red-400 animate-pulse" />
          )}
          <span>{timer === 0 ? "1x Lihat" : (remainingTime !== null ? `${remainingTime}s` : `${timer}s`)}</span>
        </div>
      </div>
      {timer > 0 && remainingTime !== null && remainingTime > 0 && (
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/30">
          <div 
            className="h-full bg-red-500 transition-all duration-1000 ease-linear"
            style={{ width: `${(remainingTime / timer) * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}

// Highly-polished Voice Message Player
function VoiceMessagePlayer({ audioSrc, isSelf, onPlayEnded, onPlayStarted }: { audioSrc: string; isSelf: boolean; onPlayEnded?: () => void; onPlayStarted?: () => void; }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = new Audio(audioSrc);
    audioRef.current = audio;

    const handlePlay = () => {
      setIsPlaying(true);
      onPlayStarted?.();
    };
    const handlePause = () => setIsPlaying(false);
    const handleTimeUpdate = () => {
      if (audioRef.current) {
        setCurrentTime(audioRef.current.currentTime);
      }
    };
    const handleLoadedMetadata = () => {
      if (audioRef.current) {
        setDuration(audioRef.current.duration);
      }
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
      onPlayEnded?.();
    };

    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("ended", handleEnded);

    audio.load();

    return () => {
      audio.pause();
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("ended", handleEnded);
    };
  }, [audioSrc]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play().catch((err) => console.error("Error playing audio:", err));
    }
  };

  const formatTime = (time: number) => {
    if (isNaN(time)) return "0:00";
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const handleProgressChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!audioRef.current) return;
    const newTime = parseFloat(e.target.value);
    audioRef.current.currentTime = newTime;
    setCurrentTime(newTime);
  };

  return (
    <div className="flex items-center gap-3 py-1.5 px-1 min-w-[210px] md:min-w-[240px]">
      <button
        onClick={togglePlay}
        type="button"
        className={`w-8 h-8 rounded-full flex items-center justify-center transition-all shrink-0 ${
          isSelf 
            ? "bg-white/20 hover:bg-white/30 text-white" 
            : "bg-[#5288c1]/15 hover:bg-[#5288c1]/25 text-[#5288c1]"
        }`}
      >
        {isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} className="ml-0.5" fill="currentColor" />}
      </button>

      <div className="flex-1 flex flex-col justify-center min-w-0">
        <input
          type="range"
          min="0"
          max={duration || 100}
          value={currentTime}
          onChange={handleProgressChange}
          className={`w-full h-1 rounded-lg appearance-none cursor-pointer ${
            isSelf ? "bg-white/30 accent-white" : "bg-slate-200 dark:bg-[#202b36] accent-[#5288c1]"
          }`}
          style={{
            backgroundSize: `${(currentTime / (duration || 100)) * 100}% 100%`,
          }}
        />
        <div className="flex justify-between items-center mt-1 text-[9px] select-none">
          <span className={isSelf ? "text-sky-100/90" : "text-kc-muted"}>
            {formatTime(currentTime)}
          </span>
          <span className={`flex items-center gap-1 ${isSelf ? "text-sky-100/90" : "text-kc-muted"}`}>
            <Volume2 size={10} />
            {formatTime(duration || 0)}
          </span>
        </div>
      </div>
    </div>
  );
}

function TimeLimitedVoicePlayer({ messageId, text, isSelf, currentProfile, senderId }: any) {
  const myUid = currentProfile?.uid;
  const parsed = parseVoiceMessage(text);
  
  if (!parsed || !parsed.once) {
    const audioSrc = parsed ? parsed.base64 : text.substring(7, text.length - 1);
    return <VoiceMessagePlayer audioSrc={audioSrc} isSelf={isSelf} />;
  }
  
  const { base64, once, openedUsers, expiredUsers } = parsed;
  const isExpiredForMe = myUid ? expiredUsers.includes(myUid) : false;
  
  const handleExpire = async () => {
    if (!myUid || isExpiredForMe) return;
    try {
      const newExpiredUsers = [...expiredUsers, myUid];
      const expiredStr = newExpiredUsers.join(",");
      const openedStr = Object.entries(openedUsers)
        .map(([uid, time]) => `${uid}=${time}`)
        .join(",");

      let updatedText = `[voice:${base64}|once:true`;
      if (openedStr) {
        updatedText += `|opened:${openedStr}`;
      }
      updatedText += `|expired:${expiredStr}]`;

      await supabase
        .from("messages")
        .update({ text: updatedText })
        .eq("id", messageId);
    } catch (err) {
      console.error("Error setting voice to expired:", err);
    }
  };

  useEffect(() => {
    return () => {
      // If it's a "view once" voice and they have started listening but unmounts, delete it
      if (once && myUid && openedUsers[myUid] && !isExpiredForMe) {
        handleExpire();
      }
    };
  }, [once, openedUsers, myUid, isExpiredForMe]);

  if (isExpiredForMe) {
    return (
      <div className="flex items-center gap-2.5 py-1 px-0.5 max-w-[260px]">
        <div className="w-8 h-8 rounded-full bg-slate-200/50 dark:bg-[#202b36] flex items-center justify-center text-slate-400 dark:text-slate-500 shrink-0">
          <Volume2 size={14} className="opacity-50" />
        </div>
        <div className="flex flex-col">
          <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
            Pesan Suara Terhapus
          </span>
        </div>
      </div>
    );
  }

  const handlePlayStarted = async () => {
    if (!myUid || openedUsers[myUid]) return;
    try {
      const nowString = new Date().toISOString();
      const newOpenedUsers = { ...openedUsers, [myUid]: nowString };
      const openedStr = Object.entries(newOpenedUsers)
        .map(([uid, time]) => `${uid}=${time}`)
        .join(",");
      let updatedText = `[voice:${base64}|once:true|opened:${openedStr}]`;
      await supabase.from("messages").update({ text: updatedText }).eq("id", messageId);
    } catch (err) {
      console.error(err);
    }
  };

  const handlePlayEnded = () => {
    handleExpire();
  };

  return (
    <div className="relative">
      <VoiceMessagePlayer 
        audioSrc={base64} 
        isSelf={isSelf} 
        onPlayStarted={handlePlayStarted}
        onPlayEnded={handlePlayEnded}
      />
      <div className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[8px] font-bold px-1.5 py-0.5 rounded-full shadow-sm">
        1x
      </div>
    </div>
  );
}

interface ChatAreaProps {
  chatId: string | null;
  currentProfile: UserProfile;
  onBack: () => void;
  isDarkMode: boolean;
}

// ... other imports

export default function ChatArea({ chatId, currentProfile, onBack, isDarkMode }: ChatAreaProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState<string>("");
  const [chatType, setChatType] = useState<"global" | "private" | "group">("global");
  const [otherParticipantName, setOtherParticipantName] = useState<string>("Memuat...");
  const [participantNames, setParticipantNames] = useState<string[]>([]);
  const [otherParticipantUid, setOtherParticipantUid] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    cleanupOldMedia();
  }, []);

  // Recording State Variables
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingTime, setRecordingTime] = useState<number>(0);
  const [isVoiceOnce, setIsVoiceOnce] = useState<boolean>(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<any>(null);

  // Time Limited Image State Variables
  const [isImageModalOpen, setIsImageModalOpen] = useState<boolean>(false);
  const [pendingImageBase64, setPendingImageBase64] = useState<string>("");
  const [selectedTimer, setSelectedTimer] = useState<number>(10);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);

  // Message Options and Editing
  const [activeMessageOptionsId, setActiveMessageOptionsId] = useState<string | null>(null);
  const [editingMessage, setEditingMessage] = useState<{ id: string; text: string } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Scroll to bottom helper
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Determine chat type & load headers
  useEffect(() => {
    if (!chatId) return;

    const fetchChatDetails = async () => {
      if (chatId === "global") {
        setChatType("global");
        setOtherParticipantName("Global Chat Room");
        setOtherParticipantUid(null);
        // Fetch all users for Global Chat Room
        const { data: allUsers } = await supabase
          .from("users")
          .select("username");
        if (allUsers) {
          setParticipantNames(allUsers.map((u: any) => u.username));
        }
      } else if (chatId.startsWith("group_")) {
        setChatType("group");
        try {
          const { data, error } = await supabase
            .from("chats")
            .select("name, participants")
            .eq("chat_id", chatId)
            .maybeSingle();
          if (!error && data) {
            setOtherParticipantName(data.name || "Grup Obrolan");
            if (data.participants) {
              const { data: usersData } = await supabase
                .from("users")
                .select("username")
                .in("id", data.participants);
              if (usersData) {
                setParticipantNames(usersData.map((u: any) => u.username));
              }
            }
          } else {
            setOtherParticipantName("Grup Obrolan");
          }
        } catch (e) {
          setOtherParticipantName("Grup Obrolan");
        }
      } else {
        setChatType("private");
        // Find the other participant's UID from chatId which is formatted as "uid1_uid2"
        const uids = chatId.split("_");
        const targetUid = uids.find((uid) => uid !== currentProfile.uid);

        if (targetUid) {
          setOtherParticipantUid(targetUid);
          setParticipantNames([currentProfile.username, otherParticipantName]); // Basic setup
          // Fetch target user's username
          try {
            const { data, error } = await supabase
              .from("users")
              .select("id, username")
              .in("id", [currentProfile.uid, targetUid]);

            if (!error && data) {
              setOtherParticipantName(data.find((u: any) => u.id !== currentProfile.uid)?.username || "Pengguna");
              setParticipantNames(data.map((u: any) => u.username));
            } else {
              setOtherParticipantName("Pengguna");
            }
          } catch (err) {
            setOtherParticipantName("Pengguna");
          }
        }
      }
    };
    
    fetchChatDetails();
  }, [chatId, currentProfile.uid]);

  // Listen for real-time messages
  useEffect(() => {
    if (!chatId) return;

    setLoading(true);

    const fetchMessages = async () => {
      try {
        const { data, error } = await supabase
          .from("messages")
          .select("*")
          .eq("chat_id", chatId)
          .order("timestamp", { ascending: true });

        if (error) throw error;

        if (data) {
          const loadedMessages: Message[] = data.map((msg) => ({
            id: msg.id,
            senderId: msg.sender_id,
            senderName: msg.sender_name,
            text: msg.text,
            timestamp: msg.timestamp ? { seconds: Math.floor(new Date(msg.timestamp).getTime() / 1000) } : null
          }));
          setMessages(loadedMessages);
        }
      } catch (err) {
        console.error("Supabase error loading messages:", err);
      } finally {
        setLoading(false);
        setTimeout(scrollToBottom, 50);
      }
    };

    fetchMessages();

    // Subscribe to new message inserts & updates for this chat in real-time
    const channel = supabase
      .channel(`chat-room-${chatId}`)
      .on(
        "postgres_changes",
        {
          event: "*", // listen to all events: INSERT, UPDATE, DELETE
          schema: "public",
          table: "messages",
          filter: `chat_id=eq.${chatId}`
        },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const newMsg = payload.new;
            const msgObject: Message = {
              id: newMsg.id,
              senderId: newMsg.sender_id,
              senderName: newMsg.sender_name,
              text: newMsg.text,
              timestamp: newMsg.timestamp ? { seconds: Math.floor(new Date(newMsg.timestamp).getTime() / 1000) } : null
            };
            setMessages((prev) => {
              if (prev.some((m) => m.id === msgObject.id)) return prev;
              return [...prev, msgObject];
            });
            setTimeout(scrollToBottom, 50);
          } else if (payload.eventType === "UPDATE") {
            const updatedMsg = payload.new;
            const msgObject: Message = {
              id: updatedMsg.id,
              senderId: updatedMsg.sender_id,
              senderName: updatedMsg.sender_name,
              text: updatedMsg.text,
              timestamp: updatedMsg.timestamp ? { seconds: Math.floor(new Date(updatedMsg.timestamp).getTime() / 1000) } : null
            };
            setMessages((prev) => {
              return prev.map((m) => (m.id === msgObject.id ? msgObject : m));
            });
          } else if (payload.eventType === "DELETE") {
            const deletedMsg = payload.old;
            setMessages((prev) => prev.filter((m) => m.id !== deletedMsg.id));
          }
        }
      )
      .subscribe();

    return () => {
      channel.unsubscribe();
    };
  }, [chatId]);

  // Auto-scroll when messages length changes
  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
    };
  }, []);

  const sendVoiceMessage = async (base64Audio: string) => {
    if (!chatId) return;

    try {
      const voiceText = isVoiceOnce ? `[voice:${base64Audio}|once:true]` : `[voice:${base64Audio}]`;
      setIsVoiceOnce(false); // Reset state
      
      // 1. Ensure parent chat row exists first
      const { data: parentChat } = await supabase
        .from("chats")
        .select("*")
        .eq("chat_id", chatId)
        .maybeSingle();

      const updateData = {
        last_message_text: "🎤 Pesan Suara",
        last_message_time: new Date().toISOString()
      };

      if (parentChat) {
        await supabase
          .from("chats")
          .update(updateData)
          .eq("chat_id", chatId);
      } else {
        await supabase
          .from("chats")
          .insert({
            chat_id: chatId,
            type: chatType,
            participants: chatType === "global" ? [] : [currentProfile.uid, otherParticipantUid],
            ...updateData
          });
      }

      // 2. Add message row
      const { error: insertError } = await supabase
        .from("messages")
        .insert({
          chat_id: chatId,
          sender_id: currentProfile.uid,
          sender_name: currentProfile.username,
          text: voiceText,
          timestamp: new Date().toISOString()
        });

      if (insertError) throw insertError;
    } catch (err) {
      console.error("Error sending voice message:", err);
    }
  };

  const handleMediaSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type.startsWith('image/')) {
      setIsCompressing(true);
      try {
        const base64 = await compressImage(file);
        setPendingImageBase64(base64);
        setIsImageModalOpen(true);
      } catch (err) {
        console.error("Failed to compress image:", err);
        alert("Gagal memuat dan mengompresi gambar.");
      } finally {
        setIsCompressing(false);
      }
    } else if (file.type.startsWith('video/')) {
      // Handle video - for now, directly read as base64 or blob
      const reader = new FileReader();
      reader.onload = async (event) => {
        const base64 = event.target?.result as string;
        // You might need a similar modal for video, or just send directly
        // For now, reuse pendingImageBase64 or create a video state
        setPendingImageBase64(base64);
        setIsImageModalOpen(true);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = "";
  };

  const sendTimeLimitedImage = async () => {
    if (!chatId || !pendingImageBase64) return;

    try {
      const imageText = selectedTimer === -1 
        ? `[image:${pendingImageBase64}|permanent:true]` 
        : `[image:${pendingImageBase64}|timer:${selectedTimer}]`;
      
      // 1. Ensure parent chat row exists first
      const { data: parentChat } = await supabase
        .from("chats")
        .select("*")
        .eq("chat_id", chatId)
        .maybeSingle();

      const updateData = {
        last_message_text: "🖼️ Foto Berbatas Waktu",
        last_message_time: new Date().toISOString()
      };

      if (parentChat) {
        await supabase
          .from("chats")
          .update(updateData)
          .eq("chat_id", chatId);
      } else {
        await supabase
          .from("chats")
          .insert({
            chat_id: chatId,
            type: chatType,
            participants: chatType === "global" ? [] : [currentProfile.uid, otherParticipantUid],
            ...updateData
          });
      }

      // 2. Add message row
      const { error: insertError } = await supabase
        .from("messages")
        .insert({
          chat_id: chatId,
          sender_id: currentProfile.uid,
          sender_name: currentProfile.username,
          text: imageText,
          timestamp: new Date().toISOString()
        });

      if (insertError) throw insertError;

      setIsImageModalOpen(false);
      setPendingImageBase64("");
    } catch (err) {
      console.error("Error sending time-limited image:", err);
      alert("Gagal mengirim gambar.");
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        
        // Convert blob to base64
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64data = reader.result as string;
          sendVoiceMessage(base64data);
        };
        reader.readAsDataURL(audioBlob);

        // Stop all tracks to release microphone
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);

      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      alert("Tidak dapat mengakses mikrofon. Pastikan izin mikrofon telah diberikan.");
    }
  };

  const stopRecording = (shouldSave: boolean) => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      if (shouldSave) {
        mediaRecorderRef.current.stop();
      } else {
        // Discard recording
        mediaRecorderRef.current.onstop = () => {
          if (mediaRecorderRef.current) {
            const stream = mediaRecorderRef.current.stream;
            stream.getTracks().forEach((track) => track.stop());
          }
        };
        mediaRecorderRef.current.stop();
      }
    }

    setIsRecording(false);
    setRecordingTime(0);
  };

  // Generic Confirmation Dialog
  const [confirmationDialog, setConfirmationDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  // Info Dialog
  const [infoDialog, setInfoDialog] = useState<{
    isOpen: boolean;
    title: string;
    content: React.ReactNode;
  } | null>(null);

  // Delete the entire chat
  const handleDeleteEntireChat = async () => {
    console.log("Attempting to delete chat with ID:", chatId);
    if (chatType === "global") {
      window.alert("Global chat room tidak dapat dihapus.");
      return;
    }
    
    setConfirmationDialog({
      isOpen: true,
      title: "Konfirmasi Hapus",
      message: "Apakah Anda yakin ingin menghapus obrolan ini secara keseluruhan? Tindakan ini akan menghapus semua pesan di dalamnya untuk kedua belah pihak.",
      onConfirm: async () => {
        setConfirmationDialog(null);
        try {
          const { error } = await supabase
            .from("chats")
            .delete()
            .eq("chat_id", chatId);

          if (error) {
            console.error("Supabase error:", error);
            throw error;
          }
          onBack();
        } catch (err) {
          console.error("Error deleting chat:", err);
        }
      }
    });
  };

  // Delete individual message
  const handleDeleteMessage = async (msgId: string) => {
    setConfirmationDialog({
      isOpen: true,
      title: "Konfirmasi Hapus",
      message: "Hapus pesan ini secara permanen?",
      onConfirm: async () => {
        setConfirmationDialog(null);
        try {
          const { error } = await supabase
            .from("messages")
            .delete()
            .eq("id", msgId);

          if (error) throw error;
          setActiveMessageOptionsId(null);
          setMessages(prev => prev.filter(msg => msg.id !== msgId));
        } catch (err) {
          console.error("Error deleting message:", err);
        }
      }
    });
  };

  // Start editing a message
  const handleStartEditMessage = (msgId: string, text: string) => {
    setEditingMessage({ id: msgId, text });
    setInputText(text);
    setActiveMessageOptionsId(null);
  };

  // Cancel editing a message
  const handleCancelEditMessage = () => {
    setEditingMessage(null);
    setInputText("");
  };

  // Send Message logic
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !chatId) return;

    const currentMsgText = inputText.trim();
    setInputText(""); // Clear input early for optimal UX feel

    if (editingMessage) {
      try {
        const { error: updateError } = await supabase
          .from("messages")
          .update({ text: currentMsgText, isEdited: true })
          .eq("id", editingMessage.id);

        if (updateError) throw updateError;
        setEditingMessage(null);
      } catch (err) {
        console.error("Error editing message:", err);
        setInputText(currentMsgText); // Give text back if failed
      }
      return;
    }

    try {
      // 1. Ensure parent chat row exists first
      const { data: parentChat } = await supabase
        .from("chats")
        .select("*")
        .eq("chat_id", chatId)
        .maybeSingle();

      const updateData = {
        last_message_text: currentMsgText,
        last_message_time: new Date().toISOString()
      };

      if (parentChat) {
        await supabase
          .from("chats")
          .update(updateData)
          .eq("chat_id", chatId);
      } else {
        await supabase
          .from("chats")
          .insert({
            chat_id: chatId,
            type: chatType,
            participants: chatType === "global" ? [] : [currentProfile.uid, otherParticipantUid],
            ...updateData
          });
      }

      // 2. Add message row
      const { error: insertError } = await supabase
        .from("messages")
        .insert({
          chat_id: chatId,
          sender_id: currentProfile.uid,
          sender_name: currentProfile.username,
          text: currentMsgText,
          timestamp: new Date().toISOString()
        });

      if (insertError) throw insertError;

    } catch (err) {
      console.error("Error sending message:", err);
      // Give text back to input if sending failed
      setInputText(currentMsgText);
    }
  };

  // If no chat is selected, show beautiful empty state
  if (!chatId) {
    return (
      <div className={`hidden md:flex flex-col flex-1 items-center justify-center p-8 text-center select-none ${
        isDarkMode ? "bg-kc-bg" : "bg-slate-50"
      }`}>
        <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-5 ${
          isDarkMode ? "bg-kc-sidebar border border-kc-border text-[#5288c1]" : "bg-white border border-slate-200 text-sky-400"
        } shadow-xl`}>
          <MessageCircle size={40} className="animate-pulse" />
        </div>
        <h2 className={`text-xl font-bold tracking-tight mb-2 ${isDarkMode ? "text-[#f5f5f5]" : "text-slate-800"}`}>
          Pilih Obrolan untuk Memulai
        </h2>
        <p className="text-kc-muted text-sm max-w-sm leading-relaxed">
          Pilih grup chat global atau cari pengguna lain untuk memulai obrolan terenkripsi lokal 1-on-1.
        </p>
      </div>
    );
  }

  return (
    <div className={`flex-1 flex flex-col h-full overflow-hidden ${
      isDarkMode ? "bg-kc-bg" : "bg-slate-50"
    }`}>
      {/* Chat Header */}
      <div className={`pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 px-4 border-b flex items-center justify-between shrink-0 cursor-pointer ${
        isDarkMode ? "border-kc-border bg-kc-sidebar/60" : "border-slate-200 bg-white"
      }`}
      onClick={() => setInfoDialog({
        isOpen: true,
        title: "Informasi Chat",
        content: (
          <div className="text-sm space-y-2">
            <p><span className="font-semibold">Nama:</span> {chatType === "global" ? "Global Chat Room" : chatType === "group" ? otherParticipantName : `@${otherParticipantName}`}</p>
            <p><span className="font-semibold">Tipe:</span> {chatType}</p>
            <p><span className="font-semibold">Chat ID:</span> {chatId}</p>
            {participantNames.length > 0 && (
              <p><span className="font-semibold">Pengguna:</span> {participantNames.join(", ")}</p>
            )}
            
            {(chatType !== "global" || currentProfile.role === "admin") && (
              <button
                onClick={() => {
                  setInfoDialog(null);
                  handleDeleteEntireChat();
                }}
                className="w-full mt-4 flex items-center justify-center gap-2 py-2 px-3 bg-red-500 hover:bg-red-600 text-white text-xs font-semibold rounded-lg transition-colors"
              >
                <Trash2 size={14} />
                Hapus Seluruh Obrolan
              </button>
            )}
          </div>
        )
      })}
      >
        <div className="flex items-center gap-3">
            <button
            onClick={(e) => {
              e.stopPropagation();
              onBack();
            }}
            className={`p-1.5 rounded-lg md:hidden transition-colors ${
              isDarkMode ? "hover:bg-[#202b36] text-slate-300" : "hover:bg-slate-100 text-slate-600"
            }`}
          >
            <ArrowLeft size={18} />
          </button>

          <div className="flex items-center gap-2.5">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white shadow-sm ${
              chatType === "global"
                ? "bg-gradient-to-tr from-sky-400 to-sky-600"
                : chatType === "group"
                ? "bg-gradient-to-tr from-emerald-500 to-emerald-700"
                : "bg-gradient-to-tr from-indigo-500 to-indigo-700"
            } uppercase`}>
              {chatType === "global" ? <Globe size={18} /> : otherParticipantName.substring(0, 2)}
            </div>

            <div className="flex flex-col">
              <span className={`font-semibold text-sm ${isDarkMode ? "text-[#f5f5f5]" : "text-slate-800"}`}>
                {chatType === "global" ? "Global Chat Room" : chatType === "group" ? otherParticipantName : `@${otherParticipantName}`}
              </span>
              <span className="text-[10px] text-[#5288c1] font-medium">
                {chatType === "global" ? "Grup Publik Terbuka" : chatType === "group" ? "Grup Obrolan" : "Pesan Pribadi Terenkripsi"}
              </span>
            </div>
          </div>
        </div>

        {/* Info label & actions */}
        <div className="flex items-center gap-2">
          <div className="text-[10px] py-1 px-2 rounded-lg bg-[#5288c1]/10 text-[#5288c1] border border-[#5288c1]/20 font-medium flex items-center gap-1 select-none">
            <span className="w-1.5 h-1.5 bg-[#5288c1] rounded-full animate-ping"></span>
            Real-time
          </div>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {loading && messages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-kc-muted text-xs">
            Menghubungkan ke server Supabase...
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center p-6 select-none opacity-60">
            <MessageCircle size={32} className="text-kc-muted mb-2" />
            <div className="text-xs text-kc-muted">Belum ada pesan di sini. Mulai percakapan sekarang!</div>
          </div>
        ) : (
          messages.map((msg) => {
            const isSelf = msg.senderId === currentProfile.uid;

            // Timestamp parsing
            let formattedTime = "";
            if (msg.timestamp) {
              try {
                let date: Date;
                if (typeof msg.timestamp === 'object' && msg.timestamp.seconds) {
                  date = new Date(msg.timestamp.seconds * 1000);
                } else {
                  date = new Date(msg.timestamp);
                }
                formattedTime = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
              } catch (e) {
                formattedTime = "";
              }
            }

            const isVoiceMsg = msg.text.startsWith("[voice:") && msg.text.endsWith("]");
            const isImageMsg = msg.text.startsWith("[image:") && msg.text.endsWith("]");
            const isExpiredImage = msg.text === "[image-expired]";

            return (
              <div
                key={msg.id || Math.random().toString()}
                className={`flex flex-col ${isSelf ? "items-end" : "items-start"}`}
              >
                {/* Bubble Outer Container */}
                <div className="max-w-[85%] md:max-w-[70%] group">
                  {/* Sender Name in global chat */}
                  {!isSelf && chatType === "global" && (
                    <span className="text-[10px] font-semibold text-[#5288c1] ml-2 mb-0.5 block">
                      @{msg.senderName}
                    </span>
                  )}

                  {/* Speech Bubble */}
                  <div
                    className={`rounded-xl shadow-sm text-sm relative break-words leading-relaxed ${
                      isVoiceMsg || isImageMsg ? "p-1.5" : "px-4 py-2.5"
                    } ${
                      isSelf
                        ? "bg-kc-message-out text-white rounded-br-none"
                        : isDarkMode
                        ? "bg-kc-message-in border border-kc-border text-[#f5f5f5] rounded-bl-none"
                        : "bg-white border border-slate-200 text-slate-800 rounded-bl-none"
                    }`}
                  >
                    {isVoiceMsg ? (
                      <TimeLimitedVoicePlayer
                        messageId={msg.id || ""}
                        text={msg.text}
                        isSelf={isSelf}
                        currentProfile={currentProfile}
                        senderId={msg.senderId}
                      />
                    ) : isImageMsg ? (
                      <TimeLimitedImagePlayer 
                        messageId={msg.id || ""}
                        text={msg.text}
                        isSelf={isSelf}
                        isDarkMode={isDarkMode}
                        currentProfile={currentProfile}
                        senderId={msg.senderId}
                      />
                    ) : isExpiredImage ? (
                      <div className="flex items-center gap-2.5 py-1 px-0.5 max-w-[260px]">
                        <div className="w-8 h-8 rounded-full bg-slate-200/50 dark:bg-[#202b36] flex items-center justify-center text-slate-400 dark:text-slate-500 shrink-0">
                          <EyeOff size={14} />
                        </div>
                        <div className="flex flex-col">
                          <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                            Foto Telah Terhapus
                          </span>
                          <span className="text-[10px] text-kc-muted">
                            Dihancurkan otomatis dari server
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="pr-12 whitespace-pre-wrap">{msg.text.endsWith(" (edited)") ? msg.text.replace(" (edited)", "") : msg.text}</p>
                    )}

                    {/* Edited Label */}
                    {!isVoiceMsg && !isImageMsg && !isExpiredImage && (msg.isEdited || msg.text.endsWith(" (edited)")) && (
                      <div className="text-[9px] opacity-70 mt-1">edited</div>
                    )}

                    {/* Ellipsis Actions Trigger */}
                    {(isSelf || currentProfile.role === "admin") && !isExpiredImage && (
                      <div className="absolute top-2 right-2 md:opacity-0 md:group-hover:opacity-100 transition-opacity flex items-center z-10">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMessageOptionsId(activeMessageOptionsId === msg.id ? null : msg.id);
                          }}
                          className={`p-0.5 rounded transition-all cursor-pointer ${
                            isSelf ? "text-sky-200 hover:bg-white/10 hover:text-white" : "text-kc-muted hover:bg-slate-100 dark:hover:bg-[#202b36] hover:text-[#5288c1]"
                          }`}
                          title="Pilihan Pesan"
                        >
                          <MoreVertical size={14} />
                        </button>
                        
                        {activeMessageOptionsId === msg.id && (
                          <div className={`absolute top-6 right-0 w-28 rounded-xl shadow-xl border py-1.5 z-20 text-xs font-semibold flex flex-col ${
                            isDarkMode 
                              ? "bg-[#17212b] border-kc-border text-slate-200" 
                              : "bg-white border-slate-100 text-slate-700"
                          } animate-fade-in`}>
                            {/* Edit button */}
                            {!isVoiceMsg && !isImageMsg && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStartEditMessage(msg.id, msg.text);
                                }}
                                className={`w-full text-left px-3 py-1.5 flex items-center gap-1.5 transition-colors cursor-pointer ${
                                  isDarkMode ? "hover:bg-[#202b36]" : "hover:bg-slate-100"
                                }`}
                              >
                                <Edit2 size={12} className="text-[#5288c1]" />
                                <span>Edit Pesan</span>
                              </button>
                            )}
                            
                            {/* Delete button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteMessage(msg.id);
                              }}
                              className={`w-full text-left px-3 py-1.5 flex items-center gap-1.5 transition-colors text-red-400 cursor-pointer ${
                                isDarkMode ? "hover:bg-[#202b36]" : "hover:bg-red-50"
                              }`}
                            >
                              <Trash2 size={12} />
                              <span>Hapus</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    
                    {/* Timestamp */}
                    <span className={`text-[9px] absolute ${
                      isVoiceMsg || isImageMsg ? "bottom-1.5 right-2" : "bottom-1 right-2"
                    } ${
                      isSelf ? "text-sky-100" : "text-kc-muted"
                    }`}>
                      {formattedTime || "..."}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Message Input Form */}
      <div className={`p-4 border-t shrink-0 ${
        isDarkMode ? "border-kc-border bg-kc-sidebar/40" : "border-slate-200 bg-white"
      }`}>
        {/* Editing indicator banner */}
        {editingMessage && (
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-dashed border-slate-200 dark:border-kc-border text-xs text-[#5288c1] font-semibold select-none animate-fade-in">
            <div className="flex items-center gap-1.5">
              <Edit2 size={12} className="animate-pulse" />
              <span>Mengedit pesan:</span>
              <span className="text-kc-muted truncate max-w-[180px] sm:max-w-[400px] font-normal italic">
                "{editingMessage.text}"
              </span>
            </div>
            <button
              type="button"
              onClick={handleCancelEditMessage}
              className="p-1 rounded-full text-red-400 hover:bg-red-500/10 cursor-pointer"
              title="Batalkan Edit"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {isRecording ? (
          <div className="flex gap-3 items-center justify-between">
            {/* Pulsing Dot & Timer */}
            <div className="flex items-center gap-2.5 pl-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
              </span>
              <span className={`text-xs font-semibold font-mono ${isDarkMode ? "text-slate-200" : "text-slate-700"}`}>
                Merekam: {Math.floor(recordingTime / 60)}:{(recordingTime % 60).toString().padStart(2, "0")}
              </span>
            </div>

            {/* Cancel (Trash) & Send (Send/Stop) Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsVoiceOnce(!isVoiceOnce)}
                className={`p-1.5 px-3 rounded-full text-[10px] font-bold border transition-colors cursor-pointer flex items-center gap-1 ${
                  isVoiceOnce 
                    ? "bg-red-500 text-white border-red-500" 
                    : isDarkMode ? "border-kc-border text-slate-400 hover:bg-[#202b36]" : "border-slate-200 text-slate-500 hover:bg-slate-100"
                }`}
                title="Aktifkan 1x Dengar"
              >
                <EyeOff size={12} className={isVoiceOnce ? "text-white" : "text-amber-500"} />
                1x
              </button>

              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="p-2.5 text-red-400 hover:bg-red-500/10 rounded-xl transition-colors cursor-pointer"
                title="Batalkan Rekaman"
              >
                <Trash2 size={18} />
              </button>
              
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="p-2.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl transition-colors cursor-pointer flex items-center justify-center"
                title="Kirim Rekaman Suara"
              >
                <Send size={18} />
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSendMessage} className="flex gap-2 items-center">
            {/* Hidden media input */}
            <input
              type="file"
              accept="image/*,video/*"
              id="media-attach-input"
              className="hidden"
              onChange={handleMediaSelect}
            />
            
            <button
              type="button"
              onClick={() => document.getElementById("media-attach-input")?.click()}
              className={`p-3 rounded-xl cursor-pointer transition-colors ${
                isDarkMode
                  ? "bg-[#242f3d] hover:bg-[#2e3b4d] text-slate-300"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-600"
              }`}
              title="Kirim Foto/Video dari Kamera"
            >
              <Camera size={18} />
            </button>

            <input
              type="text"
              placeholder="Tulis pesan..."
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              className={`flex-1 px-4 py-3 rounded-xl text-sm focus:outline-none transition-all ${
                isDarkMode
                  ? "bg-[#242f3d] text-white placeholder-kc-muted"
                  : "bg-slate-100 border border-slate-200 text-slate-800 placeholder-slate-400 focus:bg-white"
              }`}
            />
            
            {/* Record / Send Trigger */}
            {inputText.trim() ? (
              <button
                type="submit"
                className="p-3 bg-[#5288c1] hover:bg-[#6499d2] text-white rounded-xl cursor-pointer transition-colors"
                title="Kirim Pesan"
              >
                <Send size={18} />
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                className="p-3 bg-[#2b5278] hover:bg-[#32618e] text-white rounded-xl cursor-pointer transition-colors"
                title="Mulai Rekam Suara"
              >
                <Mic size={18} />
              </button>
            )}
          </form>
        )}
      </div>

      {/* Time Limited Image Upload Preview & Timer Config Modal */}
      {isImageModalOpen && pendingImageBase64 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className={`w-full max-w-sm rounded-2xl overflow-hidden shadow-2xl flex flex-col ${
            isDarkMode ? "bg-[#182533] border border-kc-border text-white" : "bg-white text-slate-800"
          }`}>
            {/* Modal Header */}
            <div className={`p-4 flex items-center justify-between border-b shrink-0 ${
              isDarkMode ? "border-kc-border bg-[#101921]" : "border-slate-100 bg-slate-50"
            }`}>
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-[#5288c1] animate-pulse" />
                <h3 className="font-bold text-xs uppercase tracking-wider">Foto Rahasia (Self-Destruct)</h3>
              </div>
              <button 
                onClick={() => {
                  setIsImageModalOpen(false);
                  setPendingImageBase64("");
                }}
                className={`p-1 rounded-lg transition-colors ${
                  isDarkMode ? "hover:bg-[#202b36] text-slate-400 hover:text-white" : "hover:bg-slate-100 text-slate-500 hover:text-slate-800"
                }`}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 flex-1 overflow-y-auto space-y-4">
              {/* Image Preview Container */}
              <div className="relative overflow-hidden rounded-xl border dark:border-kc-border bg-black/10 dark:bg-black/30 flex items-center justify-center max-h-[180px]">
                <img 
                  src={pendingImageBase64} 
                  alt="Attachment Preview" 
                  className="max-h-[180px] object-contain select-none pointer-events-none rounded-xl"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute bottom-2 left-2 bg-black/60 backdrop-blur-md text-white text-[9px] py-1 px-2 rounded-full flex items-center gap-1">
                  <Sparkles size={8} className="text-amber-400" />
                  <span>Gambar Terkompresi Otomatis</span>
                </div>
              </div>

              {/* Destruction Timer Selector */}
              <div>
                <label className="block text-[10px] font-semibold text-kc-muted uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Timer size={12} className="text-[#5288c1]" />
                  Durasi Hitung Mundur
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {[0, 5, 10, 30, 60, -1].map((seconds) => (
                    <button
                      key={seconds}
                      type="button"
                      onClick={() => setSelectedTimer(seconds)}
                      className={`py-1.5 rounded-xl text-[10px] font-bold transition-all border cursor-pointer ${
                        selectedTimer === seconds
                          ? "bg-[#5288c1] text-white border-transparent shadow-md scale-105"
                          : isDarkMode
                          ? "bg-[#202b36] border-kc-border text-slate-300 hover:bg-[#2b3a4a]"
                          : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {seconds === -1 ? "Perm" : (seconds === 0 ? "1x" : (seconds < 60 ? `${seconds}s` : `${seconds / 60}m`))}
                    </button>
                  ))}
                </div>
              </div>

              {/* Warning/Explanation Alert */}
              <div className={`p-3 rounded-xl border text-[10px] leading-relaxed flex items-start gap-2 ${
                isDarkMode 
                  ? "bg-amber-500/5 border-amber-500/20 text-amber-300" 
                  : "bg-amber-50 border-amber-200 text-amber-800"
              }`}>
                <HelpCircle size={14} className="shrink-0 mt-0.5 text-amber-500" />
                <p>
                  Foto akan terkirim dalam kondisi kabur/terkunci. Saat dibuka, waktu hitung mundur berjalan dan foto akan <strong className="underline">dihapus permanen dari database server</strong> setelah durasi berakhir.
                </p>
              </div>
            </div>

            {/* Modal Footer */}
            <div className={`p-3.5 flex gap-3.5 border-t shrink-0 ${
              isDarkMode ? "border-kc-border bg-[#101921]" : "border-slate-100 bg-slate-50"
            }`}>
              <button
                type="button"
                onClick={() => {
                  setIsImageModalOpen(false);
                  setPendingImageBase64("");
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer ${
                  isDarkMode
                    ? "bg-transparent border-kc-border hover:bg-[#202b36] text-slate-300"
                    : "bg-white border-slate-200 hover:bg-slate-100 text-slate-600"
                }`}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={sendTimeLimitedImage}
                className="flex-1 py-2 text-xs font-semibold bg-[#5288c1] hover:bg-[#6499d2] text-white rounded-xl shadow-md cursor-pointer transition-all flex items-center justify-center gap-1.5"
              >
                <Send size={10} />
                <span>Kirim Gambar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compression Loader Overlay */}
      {isCompressing && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4 bg-black/40 backdrop-blur-sm text-white">
          <div className="flex flex-col items-center gap-3 bg-slate-900/80 p-5 rounded-2xl border border-slate-800">
            <div className="w-8 h-8 border-3 border-sky-400 border-t-transparent rounded-full animate-spin"></div>
            <span className="text-xs font-semibold">Mengompresi gambar untuk keamanan server...</span>
          </div>
        </div>
      )}

      {/* Modals */}
      {confirmationDialog && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className={`p-5 rounded-2xl w-full max-w-xs ${isDarkMode ? "bg-[#17212b]" : "bg-white"}`}>
            <h3 className={`text-sm font-semibold mb-3 ${isDarkMode ? "text-white" : "text-slate-800"}`}>{confirmationDialog.title}</h3>
            <p className={`text-xs mb-5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>{confirmationDialog.message}</p>
            <div className="flex gap-3">
              <button 
                onClick={() => setConfirmationDialog(null)}
                className={`flex-1 py-2 text-xs font-semibold rounded-xl transition-colors ${isDarkMode ? "bg-[#202b36] hover:bg-[#2b3844] text-white" : "bg-slate-100 hover:bg-slate-200 text-slate-700"}`}>
                Batal
              </button>
              <button 
                onClick={confirmationDialog.onConfirm}
                className="flex-1 py-2 text-xs font-semibold bg-red-500 hover:bg-red-600 text-white rounded-xl shadow-md transition-colors">
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}

      {infoDialog && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setInfoDialog(null)}>
          <div className={`p-5 rounded-2xl w-full max-w-xs ${isDarkMode ? "bg-[#17212b]" : "bg-white"}`} onClick={(e) => e.stopPropagation()}>
            <h3 className={`text-sm font-semibold mb-3 ${isDarkMode ? "text-white" : "text-slate-800"}`}>{infoDialog.title}</h3>
            <div className={`text-xs mb-5 ${isDarkMode ? "text-slate-400" : "text-slate-500"}`}>{infoDialog.content}</div>
            <button 
              onClick={() => setInfoDialog(null)}
              className={`w-full py-2 text-xs font-semibold rounded-xl transition-colors ${isDarkMode ? "bg-[#202b36] hover:bg-[#2b3844] text-white" : "bg-slate-100 hover:bg-slate-200 text-slate-700"}`}>
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

