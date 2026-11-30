import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLenis } from '@/components/fx/SmoothScroll';
import type { DynamicProject } from '@/hooks/useDynamicProjects';
import { toast } from 'sonner';
import ReactMarkdown from 'react-markdown';
import { buildJarvisContext } from '@/lib/jarvisContext';
import { useDynamicProjects } from '@/hooks/useDynamicProjects';
import JarvisBust, { type JarvisBustHandle } from '@/components/fx/JarvisBust';
import type { BustMood } from '@/components/three/asciiBust';
import { canListen, canSpeak, listen, Speaker, type Listener } from '@/lib/voice';

/* ───────────────────────────────────────────────────────────────
   JARVIS, deux essais (2026-11-26) : l'INTERVIEW par défaut, le BUSTE QUI PARLE avec ?v=2 (même logique, deux rendus).
   L'interview : la conversation se lit comme une interview de magazine (questions en mono capitales, réponses en
   grand texte, des filets entre les échanges ; pas de bulles ni d'avatars) ; au départ, quatre questions prêtes ; sous
   chaque réponse, des liens vers les projets qu'elle cite (et vers Contact ou le CV) ; une seule ligne pour écrire,
   collée en bas de l'écran.
   Le buste qui parle : Jarvis a le visage du buste du pied de page, en grand (fx/JarvisBust) ; son humeur
   change son rendu : au repos, la gravure ; il écoute ou lit ce qu'on tape, en binaire ; il réfléchit, en pixels, en
   tournant la tête ; il répond, en ASCII, et ses grains s'envolent à chaque morceau de réponse. Sa réponse s'affiche
   dessous, comme des sous-titres (le dernier échange ; « Transcription » montre toute la conversation). Au départ,
   quatre questions prêtes. Une seule ligne pour écrire ; on touche le buste (ou « Micro ») pour lui parler.
   ─────────────────────────────────────────────────────────────── */

type Msg = { role: 'user' | 'assistant'; content: string };
type ApiMsg = { role: 'system' | 'user' | 'assistant'; content: string };

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/cyberbot-chat`;
// Mêmes limites que la fonction serveur (cyberbot-chat)
const MAX_QUESTION = 1000;
const MAX_HISTORY = 10;

async function streamChat({
  messages,
  onDelta,
  onDone,
  errors,
}: {
  messages: ApiMsg[];
  onDelta: (text: string) => void;
  onDone: () => void;
  errors: { tooMany: string; noCredits: string };
}) {
  const resp = await fetch(CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
    },
    body: JSON.stringify({ messages }),
  });

  if (resp.status === 429) {
    toast.error(errors.tooMany);
    throw new Error('Rate limited');
  }
  if (resp.status === 402) {
    toast.error(errors.noCredits);
    throw new Error('Payment required');
  }
  if (!resp.ok || !resp.body) throw new Error('Failed to start stream');

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let textBuffer = '';
  let streamDone = false;

  while (!streamDone) {
    const { done, value } = await reader.read();
    if (done) break;
    textBuffer += decoder.decode(value, { stream: true });

    let newlineIndex: number;
    while ((newlineIndex = textBuffer.indexOf('\n')) !== -1) {
      let line = textBuffer.slice(0, newlineIndex);
      textBuffer = textBuffer.slice(newlineIndex + 1);

      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (line.startsWith(':') || line.trim() === '') continue;
      if (!line.startsWith('data: ')) continue;

      const jsonStr = line.slice(6).trim();
      if (jsonStr === '[DONE]') {
        streamDone = true;
        break;
      }

      try {
        const parsed = JSON.parse(jsonStr);
        const content = parsed.choices?.[0]?.delta?.content as string | undefined;
        if (content) onDelta(content);
      } catch {
        textBuffer = line + '\n' + textBuffer;
        break;
      }
    }
  }

  if (textBuffer.trim()) {
    for (let raw of textBuffer.split('\n')) {
      if (!raw) continue;
      if (raw.endsWith('\r')) raw = raw.slice(0, -1);
      if (raw.startsWith(':') || raw.trim() === '') continue;
      if (!raw.startsWith('data: ')) continue;
      const jsonStr = raw.slice(6).trim();
      if (jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr);
        const content = parsed.choices?.[0]?.delta?.content as string | undefined;
        if (content) onDelta(content);
      } catch { /* ignore */ }
    }
  }

  onDone();
}

// Projets cités dans une réponse (titre entier, ou tous ses mots importants), plus Contact et le CV s'il en parle
const norm = (v: string) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const STOP = new Set(['dans', 'pour', 'avec', 'sans', 'sous', 'from', 'with', 'into', 'the', 'and']);
function citedLinks(answer: string, projects: DynamicProject[]) {
  const a = norm(answer);
  const cited = projects.filter((pr) => {
    const t = norm(pr.title);
    if (t.length > 2 && a.includes(t)) return true;
    const words = t.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));
    return words.length > 0 && words.every((w) => a.includes(w));
  }).slice(0, 3);
  return { cited, contact: /\bcontact\b/.test(a), cv: /\bcv\b/.test(a) };
}

const Chatbot = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.startsWith('en') ? 'en' : 'fr';
  const { data: projects = [] } = useDynamicProjects();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [talking, setTalking] = useState(false); // Jarvis parle (synthèse vocale)
  const [voiceOn, setVoiceOn] = useState(() => {
    try { return localStorage.getItem('florian-jarvis-voice') !== 'off'; } catch { return true; }
  });
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const bust = useRef<JarvisBustHandle>(null);
  const dock = useRef<HTMLDivElement>(null);
  const [inset, setInset] = useState(0);       // place gardée en bas pour les sous-titres : le buste se cadre au-dessus
  const [all, setAll] = useState(false);        // « Transcription » : toute la conversation, sinon le dernier échange
  const { search } = useLocation();
  const bustView = new URLSearchParams(search).get('v') === '2';   // l'essai du buste qui parle
  const lenis = useLenis();
  const log = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = dock.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setInset(Math.round(el.offsetHeight + 16)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // État lu par les fonctions appelées plus tard (fin de l'écoute, fin de la voix) : toujours à jour
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;
  const busy = useRef(false);
  const listener = useRef<Listener | null>(null);
  const speaker = useRef<Speaker | null>(null);
  const conversation = useRef(false); // conversation vocale : le micro se rouvre après chaque réponse dite à voix haute

  // Buste : les sous-titres descendent avec la réponse. Interview : une nouvelle question vient en haut de l'écran
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages]);
  const asked = messages.filter((m) => m.role === 'user').length;
  useEffect(() => {
    const el = log.current?.lastElementChild as HTMLElement | null | undefined;
    // la première question est déjà sous le titre (sauf sur téléphone, où le titre prend l'écran)
    if (!el || asked < (window.innerWidth < 768 ? 1 : 2)) return;
    const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 64;
    // une image plus tard, la page a grandi (le nouvel échange garde un écran de haut) : le défilement doux recalcule
    // sa hauteur avant d'y aller (sinon il s'arrête à l'ancienne fin de page)
    const raf = requestAnimationFrame(() => {
      if (lenis) {
        lenis.resize();
        lenis.scrollTo(el, { offset: -(navH + 28), duration: 1 });
      } else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - navH - 28, behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [asked, lenis]);

  // Voix chargées à l'avance ; en quittant la page, le micro et la voix s'arrêtent
  useEffect(() => {
    if (canSpeak) window.speechSynthesis.getVoices();
    return () => {
      conversation.current = false;
      listener.current?.abort();
      if (canSpeak) window.speechSynthesis.cancel();
    };
  }, []);

  /* Coupe la parole à Jarvis, sans rouvrir le micro */
  const hush = () => {
    const current = speaker.current;
    speaker.current = null;
    current?.stop();
    setTalking(false);
  };

  const send = async (override?: string, spoken = false) => {
    const text = (override ?? input).trim().slice(0, MAX_QUESTION);
    if (!text || busy.current) return;
    busy.current = true;

    const userMsg: Msg = { role: 'user', content: text };
    const history = messagesRef.current;
    setInput('');
    setMessages(prev => [...prev, userMsg]);
    setIsLoading(true);

    // Question posée à voix haute : Jarvis répond aussi à voix haute (si sa voix est activée),
    // puis le micro se rouvre pour la suite de la conversation
    hush();
    const voice: Speaker | null = spoken && voiceOnRef.current && canSpeak
      ? new Speaker(lang, (on) => {
        if (speaker.current !== voice) return;
        setTalking(on);
        if (!on) {
          speaker.current = null;
          if (conversation.current) startListening();
        }
      })
      : null;
    speaker.current = voice;

    let assistantSoFar = '';
    const upsertAssistant = (chunk: string) => {
      assistantSoFar += chunk;
      setMessages(prev => {
        const last = prev[prev.length - 1];
        if (last?.role === 'assistant') {
          return prev.map((m, i) => (i === prev.length - 1 ? { ...m, content: assistantSoFar } : m));
        }
        return [...prev, { role: 'assistant', content: assistantSoFar }];
      });
    };

    try {
      await streamChat({
        // Le contexte à jour (date, projets, profil) précède la conversation, sans être affiché
        // (le serveur ne garde que les 10 derniers messages : on n'envoie pas plus)
        messages: [{ role: 'system', content: buildJarvisContext({ projects, lang: i18n.language }) }, ...history.slice(-(MAX_HISTORY - 1)), userMsg],
        onDelta: (chunk) => { upsertAssistant(chunk); voice?.push(chunk); bust.current?.puff(); },
        onDone: () => { busy.current = false; setIsLoading(false); voice?.end(); },
        errors: { tooMany: t('chatbot.tooMany'), noCredits: t('chatbot.noCredits') },
      });
    } catch (e) {
      console.error(e);
      busy.current = false;
      setIsLoading(false);
      conversation.current = false;
      if (speaker.current === voice) hush();
    }
  };
  const sendRef = useRef(send);
  sendRef.current = send;

  /* Micro : écoute une question, l'affiche au fil de la parole, puis l'envoie.
     Un silence (rien de compris) termine la conversation vocale. */
  const startListening = () => {
    if (!canListen || listener.current || busy.current) return;
    hush();
    setInput('');
    setListening(true);
    listener.current = listen({
      lang: lang === 'fr' ? 'fr-FR' : 'en-US',
      onText: setInput,
      onError: (error) => {
        conversation.current = false;
        if (error === 'not-allowed' || error === 'service-not-allowed') toast.error(t('chatbot.micDenied'));
        else if (error !== 'no-speech' && error !== 'aborted') toast.error(t('chatbot.micError'));
      },
      onEnd: (heard) => {
        listener.current = null;
        setListening(false);
        if (heard) {
          conversation.current = true;
          sendRef.current(heard, true);
        } else {
          conversation.current = false;
          setInput('');
        }
      },
    });
    if (!listener.current) setListening(false);
  };

  // Toucher le micro (ou Jarvis) : écouter ; pendant l'écoute, terminer et envoyer ce qui a été dit
  const toggleMic = () => {
    if (listener.current) listener.current.stop();
    else startListening();
  };

  // Voix de Jarvis : la couper l'arrête aussitôt et termine la conversation vocale
  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    try { localStorage.setItem('florian-jarvis-voice', next ? 'on' : 'off'); } catch { /* stockage indisponible */ }
    if (!next) { conversation.current = false; hush(); }
  };

  // Humeur de Jarvis (son buste) : il écoute (micro) ou lit ce qu'on tape, réfléchit en attendant la réponse, puis répond
  // (texte qui arrive, ou sa voix) ; sinon, au repos
  const typing = input.trim().length > 0 && !isLoading;
  const mood: BustMood = listening || typing ? 'listening'
    : isLoading && messages[messages.length - 1]?.role !== 'assistant' ? 'thinking'
    : isLoading || talking ? 'speaking' : 'idle';
  const status = {
    listening: listening ? t('chatbot.st.listening') : t('chatbot.st.reading'),
    thinking: t('chatbot.st.thinking'),
    speaking: t('chatbot.st.speaking'),
    idle: canListen ? t('chatbot.voiceHint') : t('chatbot.st.idle'),
  }[mood];

  // sous-titres : le dernier échange (sa question, puis la réponse), ou toute la conversation
  let from = messages.length;
  while (from > 0 && messages[from - 1].role !== 'user') from--;
  const shown = all ? messages : messages.slice(Math.max(0, from - 1));
  const suggestions = [t('chatbot.s1'), t('chatbot.s2'), t('chatbot.s3'), t('chatbot.s4')];

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  // l'interview : les échanges (question, puis réponse), et les questions prêtes pas encore posées
  const exchanges: { q: string; a: string }[] = [];
  messages.forEach((m) => {
    if (m.role === 'user') exchanges.push({ q: m.content, a: '' });
    else if (exchanges.length) exchanges[exchanges.length - 1].a = m.content;
  });
  const askedSet = new Set(messages.filter((m) => m.role === 'user').map((m) => m.content));
  const remaining = suggestions.filter((q) => !askedSet.has(q));
  const statusLine = (
    <p className="iv__status" aria-live="polite"><span>Jarvis</span>{mood === 'idle' ? t('chatbot.st.idle') : status}</p>
  );
  const controls = (
    <div className="jv__ctrls">
      {canListen && (
        <button type="button" className="jv__ctrl" onClick={toggleMic} disabled={isLoading} aria-pressed={listening}>
          {listening ? t('chatbot.micStop') : t('chatbot.micShort')}
        </button>
      )}
      {canSpeak && (
        <button type="button" className="jv__ctrl" onClick={toggleVoice} aria-pressed={voiceOn} title={t('chatbot.voice')}>
          {t('chatbot.voiceShort')}[{voiceOn ? 'ON' : 'OFF'}]
        </button>
      )}
      <button type="button" className="jv__ctrl jv__ctrl--send" onClick={() => send()} disabled={!input.trim() || isLoading}>
        {t('chatbot.send')} <span aria-hidden="true">↵</span>
      </button>
    </div>
  );

  if (!bustView) return (
    <div ref={page} className="iv">
      <div className="container-x iv__wrap">
        <header className="iv__head">
          <p className="iv__eyebrow">{t('chatbot.ivEyebrow')}</p>
          <h1 className="iv__title">{t('chatbot.ivTitle')}</h1>
          <p className="iv__lede">{t('chatbot.intro')}</p>
        </header>

        {/* questions prêtes (avant la première question) */}
        {exchanges.length === 0 && (
          <ul className="iv__ready">
            {suggestions.map((q) => (
              <li key={q}>
                <button type="button" className="iv__ask" onClick={() => send(q)} disabled={isLoading}>
                  {q}<span aria-hidden="true">→</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* l'interview : chaque échange, une question puis sa réponse, entre deux filets */}
        <div ref={log} className="iv__log">
          {exchanges.map(({ q, a }, i) => {
            const last = i === exchanges.length - 1;
            const done = !(last && isLoading);
            const links = done && a ? citedLinks(a, projects) : null;
            return (
              <article key={i} className="iv__ex">
                <p className="iv__q"><span>Q.</span>{q}</p>
                <div className="iv__a">
                  <span className="iv__who" aria-hidden="true">R.</span>
                  <div className="iv__text">
                    {a ? <ReactMarkdown>{a}</ReactMarkdown> : <span className="iv__wait" aria-label={t('chatbot.st.thinking')} />}
                  </div>
                </div>
                {links && (links.cited.length > 0 || links.contact || links.cv) && (
                  <p className="iv__links">
                    {links.cited.map((pr) => (
                      <Link key={pr.id} to={`/projects/dynamic-${pr.id}`} className="iv__link">{t('chatbot.seeProject')} · {pr.title} <span aria-hidden="true">↗</span></Link>
                    ))}
                    {links.contact && <Link to="/contact" className="iv__link">{t('chatbot.writeTo')} <span aria-hidden="true">↗</span></Link>}
                    {links.cv && <Link to="/cv" className="iv__link">{t('chatbot.seeCv')} <span aria-hidden="true">↗</span></Link>}
                  </p>
                )}
              </article>
            );
          })}
        </div>

        {/* une seule ligne pour écrire, collée en bas de l'écran ; au-dessus, l'état et les questions pas encore posées */}
        <div className="iv__bar">
          {statusLine}
          {exchanges.length > 0 && remaining.length > 0 && !isLoading && (
            <p className="iv__more">
              <span>{t('chatbot.also')}</span>
              {remaining.map((q) => <button key={q} type="button" className="jv__ask" onClick={() => send(q)}>{q}</button>)}
            </p>
          )}
          <div className="jv__bar">
            <label className="jv__field">
              <span className="jv__prompt" aria-hidden="true">Q.</span>
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={e => { setInput(e.target.value); conversation.current = false; }}
                onKeyDown={handleKeyDown}
                maxLength={MAX_QUESTION}
                placeholder={listening ? t('chatbot.listening') : t('chatbot.placeholder')}
                disabled={isLoading}
                aria-label={t('chatbot.placeholder')}
                className="jv__input"
              />
            </label>
            {controls}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div ref={page} className="jv">
      <h1 className="sr-only">Jarvis</h1>
      <JarvisBust
        ref={bust}
        mood={mood}
        inset={inset}
        onTouch={canListen && !isLoading ? toggleMic : undefined}
        label={canListen ? t('chatbot.mic') : undefined}
      />

      <div ref={dock} className="jv__dock">
        <p className="jv__status" aria-live="polite"><span>Jarvis</span>{status}</p>

        {/* sous-titres */}
        <div ref={scroller} data-lenis-prevent className="jv__subs">
          {messages.length === 0 ? (
            <div className="jv__intro">
              <p className="jv__intro-text">{t('chatbot.intro')}</p>
              <ul className="jv__suggest">
                {suggestions.map((q) => (
                  <li key={q}><button type="button" className="jv__ask" onClick={() => send(q)} disabled={isLoading}>{q}</button></li>
                ))}
              </ul>
            </div>
          ) : shown.map((msg, i) => (msg.role === 'user' ? (
            <p key={i} className="jv__q"><span>{t('chatbot.you')}</span>{msg.content}</p>
          ) : (
            <div key={i} className="jv__a"><ReactMarkdown>{msg.content}</ReactMarkdown></div>
          )))}
        </div>

        {/* une seule ligne pour écrire, et les réglages en texte */}
        <div className="jv__bar">
          <label className="jv__field">
            <span className="jv__prompt" aria-hidden="true">&gt;</span>
            <input
              ref={inputRef}
              type="text"
              value={input}
              // Taper au clavier termine la conversation vocale
              onChange={e => { setInput(e.target.value); conversation.current = false; }}
              onKeyDown={handleKeyDown}
              maxLength={MAX_QUESTION}
              placeholder={listening ? t('chatbot.listening') : t('chatbot.placeholder')}
              disabled={isLoading}
              aria-label={t('chatbot.placeholder')}
              className="jv__input"
            />
          </label>
          <div className="jv__ctrls">
            {canListen && (
              <button type="button" className="jv__ctrl" onClick={toggleMic} disabled={isLoading} aria-pressed={listening}>
                {listening ? t('chatbot.micStop') : t('chatbot.micShort')}
              </button>
            )}
            {canSpeak && (
              <button type="button" className="jv__ctrl" onClick={toggleVoice} aria-pressed={voiceOn} title={t('chatbot.voice')}>
                {t('chatbot.voiceShort')}[{voiceOn ? 'ON' : 'OFF'}]
              </button>
            )}
            {messages.length > 2 && (
              <button type="button" className="jv__ctrl" onClick={() => setAll((v) => !v)} aria-pressed={all}>
                {all ? t('chatbot.lastOnly') : t('chatbot.transcript')}
              </button>
            )}
            <button type="button" className="jv__ctrl jv__ctrl--send" onClick={() => send()} disabled={!input.trim() || isLoading}>
              {t('chatbot.send')} <span aria-hidden="true">↵</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Chatbot;
