import React, { useEffect, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Check,
  ChevronLeft,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Mail,
  Moon,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import { auth, db, googleProvider } from '../lib/firebase';
import { writeAuditLog } from '../lib/firestoreActions';
import { t } from '../i18n/translations';
import type { Language, ThemeMode } from '../types/oilcom';
import {
  OILCOM_LPG_CYLINDERS_SRC,
  OILCOM_TANKER_CUTOUT_SRC,
  OilcomCamelMark,
  OilcomFullLogo,
} from './OilcomBrand';

interface AuthScreenProps {
  lang: Language;
  setLang: (lang: Language) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  onBackToHome?: () => void;
}

const INTRO_STORAGE_KEY = 'oilcom_auth_intro_v1';

export function AuthScreen({
  lang,
  setLang,
  theme,
  setTheme,
  onBackToHome,
}: AuthScreenProps) {
  const [showMobileIntro, setShowMobileIntro] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(INTRO_STORAGE_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [introSlide, setIntroSlide] = useState(0);

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [acceptTerms, setAcceptTerms] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (lockUntil <= Date.now()) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= lockUntil) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockUntil]);

  const lockRemainingSec = Math.max(0, Math.ceil((lockUntil - nowMs) / 1000));

  const dismissMobileIntro = () => {
    setShowMobileIntro(false);
    try {
      window.localStorage.setItem(INTRO_STORAGE_KEY, '1');
    } catch {
      // ignore storage failure
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await signInWithPopup(auth, googleProvider);
      void writeAuditLog({
        action: 'USER_LOGIN',
        targetCollection: 'users',
        targetId: cred.user.uid,
        summary: `Google Sign-In (${rememberMe ? 'persistent' : 'session'})`,
      }).catch(() => {});
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg(
          lang === 'sw'
            ? 'Dirisha la kuingia lilifungwa. Tafadhali jaribu tena.'
            : 'Sign-in popup was closed. Please try again.'
        );
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg(
          lang === 'sw'
            ? 'Majaribio mengi mno. Tafadhali subiri kidogo kabla ya kujaribu tena.'
            : 'Too many attempts. Please wait a moment before trying again.'
        );
      } else {
        setErrorMsg(
          lang === 'sw'
            ? 'Imeshindikana kuingia kwa Google. Tafadhali jaribu tena.'
            : 'Google Sign-In could not be completed. Please try again.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setErrorMsg(
        lang === 'sw'
          ? 'Tafadhali weka barua pepe sahihi.'
          : 'Please enter a valid email address.'
      );
      return;
    }

    if (mode === 'login' && lockUntil > Date.now()) {
      const waitSec = Math.max(1, Math.ceil((lockUntil - Date.now()) / 1000));
      setErrorMsg(
        lang === 'sw'
          ? `Majaribio mengi yameshindwa. Tafadhali subiri sekunde ${waitSec}.`
          : `Too many failed attempts. Please wait ${waitSec}s before trying again.`
      );
      return;
    }

    if (mode === 'forgot') {
      setBusy(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg(
          lang === 'sw'
            ? 'Ikiwa akaunti iliyosajiliwa ipo, kiungo cha kurejesha nywila kimetumwa kwenye barua pepe hiyo.'
            : 'If an account matches this email, a password reset link has been sent.'
        );
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/too-many-requests') {
          setErrorMsg(
            lang === 'sw'
              ? 'Maombi mengi mno. Tafadhali subiri kidogo na ujaribu tena.'
              : 'Too many requests. Please wait a moment and try again.'
          );
        } else if (code === 'auth/network-request-failed') {
          setErrorMsg(
            lang === 'sw'
              ? 'Tatizo la mtandao. Hakikisha muunganisho wako na ujaribu tena.'
              : 'Network error. Check your connection and try again.'
          );
        } else {
          // Uniform response prevents email/account enumeration
          setInfoMsg(
            lang === 'sw'
              ? 'Ikiwa akaunti iliyosajiliwa ipo, kiungo cha kurejesha nywila kimetumwa kwenye barua pepe hiyo.'
              : 'If an account matches this email, a password reset link has been sent.'
          );
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'login') {
      if (!password || password.length < 6) {
        setErrorMsg(
          lang === 'sw'
            ? 'Barua pepe au nywila si sahihi.'
            : 'Invalid email or password.'
        );
        return;
      }
    } else if (mode === 'register') {
      if (!fullName.trim() || fullName.trim().length < 2) {
        setErrorMsg(
          lang === 'sw' ? 'Jaza jina kamili.' : 'Full name is required.'
        );
        return;
      }
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,128}$/.test(password)) {
        setErrorMsg(
          lang === 'sw'
            ? 'Nywila lazima iwe na angalau herufi 8 zikiwemo herufi na namba.'
            : 'Password must be at least 8 characters and include both letters and numbers.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg(
          lang === 'sw' ? 'Nywila hazifanani.' : 'Passwords do not match.'
        );
        return;
      }
      if (!acceptTerms) {
        setErrorMsg(
          lang === 'sw'
            ? 'Tafadhali kubali vigezo na masharti kuendelea.'
            : 'Please agree to the Terms of Use and Privacy Policy.'
        );
        return;
      }
    }

    setBusy(true);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      if (mode === 'login') {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        setFailedAttempts(0);
        setLockUntil(0);
        void writeAuditLog({
          action: 'USER_LOGIN',
          targetCollection: 'users',
          targetId: cred.user.uid,
          summary: `Email/Password Sign-In (${rememberMe ? 'persistent' : 'session'})`,
        }).catch(() => {});
      } else {
        const cred = await createUserWithEmailAndPassword(
          auth,
          cleanEmail,
          password
        );
        const cleanName = fullName.trim().slice(0, 120);
        await updateProfile(cred.user, { displayName: cleanName });
        try {
          await updateDoc(doc(db, 'users', cred.user.uid), {
            fullName: cleanName,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // ensureUserDocuments may still be creating the doc with updated displayName
        }
        void writeAuditLog({
          action: 'USER_REGISTER',
          targetCollection: 'users',
          targetId: cred.user.uid,
          summary: `New customer registration: ${cleanName}`,
        }).catch(() => {});
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          lang === 'sw'
            ? 'Kuingia kwa Barua Pepe/Nywila hakujawashwa kwa sasa. Tumia kitufe cha "Ingia kwa Google" hapa chini.'
            : 'Email/Password sign-in is currently unavailable. Please use "Continue with Google" below.'
        );
      } else if (code === 'auth/too-many-requests') {
        const nextLock = Date.now() + 30_000;
        setLockUntil(nextLock);
        setNowMs(Date.now());
        setErrorMsg(
          lang === 'sw'
            ? 'Majaribio mengi mno ya kuingia. Tafadhali subiri sekunde 30 kabla ya kujaribu tena.'
            : 'Too many login attempts. Please wait 30 seconds before trying again.'
        );
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg(
          lang === 'sw'
            ? 'Barua pepe hii tayari imesajiliwa. Jaribu kuingia au tumia Sahau Nywila.'
            : 'An account with this email already exists. Try logging in or resetting your password.'
        );
      } else if (code === 'auth/weak-password') {
        setErrorMsg(
          lang === 'sw'
            ? 'Nywila ni dhaifu sana. Tumia angalau herufi 8 zikiwemo herufi na namba.'
            : 'Password is too weak. Use at least 8 characters with letters and numbers.'
        );
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg(
          lang === 'sw'
            ? 'Tatizo la mtandao. Hakikisha muunganisho wako na ujaribu tena.'
            : 'Network error. Check your connection and try again.'
        );
      } else {
        if (mode === 'login') {
          const nextAttempts = failedAttempts + 1;
          setFailedAttempts(nextAttempts);
          if (nextAttempts >= 5) {
            const nextLock = Date.now() + 30_000;
            setLockUntil(nextLock);
            setNowMs(Date.now());
            setFailedAttempts(0);
            setErrorMsg(
              lang === 'sw'
                ? 'Majaribio 5 yameshindwa. Umezuiwa kwa sekunde 30 kwa usalama.'
                : '5 failed attempts detected. Login locked for 30 seconds for security.'
            );
          } else {
            setErrorMsg(
              lang === 'sw'
                ? 'Barua pepe au nywila si sahihi. Tafadhali hakikisha na ujaribu tena.'
                : 'Invalid email or password. Please check your credentials and try again.'
            );
          }
        } else {
          setErrorMsg(
            lang === 'sw'
              ? 'Usajili haujakamilika. Tafadhali hakikisha taarifa zako na ujaribu tena.'
              : 'Registration could not be completed. Please review your details and try again.'
          );
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const introSlides = [
    {
      title:
        lang === 'sw'
          ? 'Mafuta Bora,\nWakati Wowote, Popote.'
          : 'Premium Energy.\nAnytime, Anywhere.',
      subtitle:
        lang === 'sw'
          ? 'Pata petroli, dizeli na huduma bora za vituo vya OILCOM kote Tanzania kwa urahisi.'
          : 'Refuel with trusted Petrol, Diesel, and fleet vouchers across OILCOM stations nationwide.',
      visual: (
        <div className="relative -mx-4 w-[calc(100%+2rem)] flex items-center justify-center">
          <img
            src={OILCOM_TANKER_CUTOUT_SRC}
            alt="OILCOM Energy Tanker"
            className="w-full h-auto max-h-[320px] sm:max-h-[360px] object-contain drop-shadow-[0_24px_44px_rgba(0,0,0,0.72)] -mt-6 block"
          />
        </div>
      ),
    },
    {
      title:
        lang === 'sw'
          ? 'O-GAS Safi,\nMpaka Mlangoni Kwako.'
          : 'Official O-GAS,\nDelivered Fast.',
      subtitle:
        lang === 'sw'
          ? 'Agiza mitungi ya O-GAS (6kg, 15kg au 38kg) na ufuatilie usafirishaji mubashara.'
          : 'Order O-GAS 6kg, 15kg, or 38kg cylinders from nearby dealers with live delivery tracking.',
      visual: (
        <div className="relative w-full flex items-center justify-center py-2">
          <img
            src={OILCOM_LPG_CYLINDERS_SRC}
            alt="O-GAS Cylinders 6kg 15kg 38kg"
            className="h-[275px] sm:h-[310px] w-auto max-w-[92%] object-contain drop-shadow-[0_24px_48px_rgba(0,0,0,0.72)]"
          />
        </div>
      ),
    },
    {
      title:
        lang === 'sw'
          ? 'Kusanya Pointi\nKila Unapojaza.'
          : 'Earn Rewards\nWith Every Refill.',
      subtitle:
        lang === 'sw'
          ? 'Tumia QR ya OILCOM Rewards kupata punguzo la papo hapo na vocha za zawadi.'
          : 'Scan your verified OILCOM Rewards QR code to collect points and redeem instant vouchers.',
      visual: (
        <div className="relative w-full py-4 flex items-center justify-center">
          <OilcomFullLogo className="w-56 sm:w-64 drop-shadow-[0_18px_40px_rgba(0,0,0,0.65)]" />
        </div>
      ),
    },
  ];

  const activeIntro = introSlides[introSlide] || introSlides[0];

  return (
    <div
      className="min-h-[100dvh] flex flex-col lg:grid lg:grid-cols-2 text-white relative overflow-hidden"
      style={{
        background:
          'radial-gradient(ellipse 85% 55% at 50% 20%, rgba(30, 74, 176, 0.34), transparent 70%), linear-gradient(180deg, #0D162D 0%, #152345 48%, #091124 100%)',
      }}
    >
      {/* Top 3-Color OILCOM Ribbon */}
      <div className="absolute top-0 inset-x-0 h-1 grid grid-cols-3 z-30">
        <span className="bg-[#1D4ED8]" />
        <span className="bg-[#D92027]" />
        <span className="bg-[#F5B800]" />
      </div>

      {/* MOBILE ONBOARDING SLIDES (Sleek full-height dark showcase on first visit) */}
      {showMobileIntro && (
        <div className="lg:hidden min-h-[100dvh] flex flex-col justify-between px-5 pt-6 pb-8 relative z-20">
          {/* Top Dots + Skip */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {introSlides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => setIntroSlide(idx)}
                  className={`h-2.5 rounded-full transition-all cursor-pointer ${
                    idx === introSlide
                      ? 'w-2.5 bg-white shadow-[0_0_10px_rgba(255,255,255,0.65)]'
                      : 'w-2.5 bg-white/30 hover:bg-white/50'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={dismissMobileIntro}
              className="px-3 py-1.5 rounded-full text-xs font-semibold text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              {lang === 'sw' ? 'Ruka' : 'Skip'}
            </button>
          </div>

          {/* Centered Visual Showcase */}
          <div className="my-auto py-6 flex items-center justify-center">
            {activeIntro.visual}
          </div>

          {/* Bottom Editorial Copy + Glowing Pill CTA */}
          <div className="space-y-4">
            <h1 className="font-display text-[26px] font-extrabold leading-[1.18] tracking-tight text-white whitespace-pre-line">
              {activeIntro.title}
            </h1>
            <p className="text-sm text-slate-300/85 leading-relaxed max-w-sm">
              {activeIntro.subtitle}
            </p>
            <button
              type="button"
              onClick={() => {
                if (introSlide < introSlides.length - 1) {
                  setIntroSlide((prev) => prev + 1);
                } else {
                  dismissMobileIntro();
                }
              }}
              className="mt-2 w-full py-3.5 px-6 rounded-full bg-gradient-to-b from-[#1342A8] via-[#0B2A6F] to-[#061844] border border-blue-400/35 shadow-[0_10px_30px_rgba(19,66,168,0.6),inset_0_1px_1px_rgba(255,255,255,0.22)] text-white font-bold text-sm tracking-wide cursor-pointer hover:brightness-110 active:scale-[0.99] transition-all"
            >
              {introSlide < introSlides.length - 1
                ? lang === 'sw'
                  ? 'Endelea'
                  : 'Continue'
                : lang === 'sw'
                  ? 'Anza Sasa'
                  : 'Get Started'}
            </button>
          </div>
        </div>
      )}

      {/* DESKTOP LEFT PANEL (Brand Showcase & Pillars) */}
      <div className="hidden lg:flex relative flex-col justify-between p-12 xl:p-14 border-r border-white/10 overflow-hidden">
        <div className="flex items-center justify-between gap-3">
          {onBackToHome ? (
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-[#F5B800]" />
              <span>{lang === 'sw' ? 'Rudi Nyumbani' : 'Back to Home'}</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === 'sw' ? 'en' : 'sw')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#F5B800]" />
              {lang === 'sw' ? 'SW / EN' : 'EN / SW'}
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              aria-label="Toggle theme"
              className="p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-white transition-colors cursor-pointer"
            >
              {theme === 'light' ? (
                <Moon className="w-4 h-4 text-[#F5B800]" />
              ) : (
                <Sun className="w-4 h-4 text-[#F5B800]" />
              )}
            </button>
          </div>
        </div>

        <div className="my-auto max-w-lg">
          <div className="inline-flex items-center gap-3 mb-6">
            <OilcomFullLogo className="w-56 xl:w-64" />
          </div>
          <h1 className="font-display text-4xl xl:text-5xl font-extrabold tracking-tight leading-tight text-white">
            {t(lang, 'tagline')}
          </h1>
          <p className="mt-4 text-blue-100/80 text-base leading-relaxed max-w-md">
            {lang === 'sw'
              ? 'Jukwaa moja la kisasa la OILCOM — Mafuta bora, Gesi ya O-GAS, Pointi za Zawadi na Ramani ya Vituo kote Tanzania.'
              : 'One unified OILCOM platform — Premium Fuel, O-GAS delivery, Loyalty Rewards, and nationwide Station Finder.'}
          </p>

          <div className="mt-8 grid grid-cols-2 gap-4 text-sm text-blue-100/90">
            <div className="p-4 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-md">
              <p className="font-semibold text-[#F5B800]">OILCOM Rewards</p>
              <p className="mt-1 text-xs text-blue-100/75">
                {lang === 'sw'
                  ? 'QR Salama & Pointi Kila Ununuzi'
                  : 'Verified QR & Loyalty Points'}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-md">
              <p className="font-semibold text-[#FF5C63]">O-GAS & Fuel</p>
              <p className="mt-1 text-xs text-blue-100/75">
                {lang === 'sw'
                  ? 'O-GAS 6kg, 15kg, 38kg & Vocha za Mafuta'
                  : 'O-GAS Delivery & Prepaid Fuel'}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-md">
              <p className="font-semibold text-[#F5B800]">
                {lang === 'sw' ? 'Vituo vya Karibu' : 'Station Finder'}
              </p>
              <p className="mt-1 text-xs text-blue-100/75">
                {lang === 'sw'
                  ? 'Ramani Mubashara & Maelekezo'
                  : 'Live Map & Turn-by-Turn Routes'}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-md">
              <p className="font-semibold text-[#F5B800]">
                {lang === 'sw' ? 'Malipo ya QR & Simu' : 'QR & Mobile Pay'}
              </p>
              <p className="mt-1 text-xs text-blue-100/75">
                {lang === 'sw'
                  ? 'M-Pesa, Airtel Money & Mixx by Yas'
                  : 'Fast Mobile Money & QR Checkout'}
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-blue-200/55">
          OILCOM SUPER APP · Tanzania Energy & LPG Ecosystem
        </p>
      </div>

      {/* AUTH FORM PANEL (Mobile Glassmorphic Full Screen / Desktop Centered Card) */}
      <div
        className={`${
          showMobileIntro ? 'hidden lg:flex' : 'flex'
        } flex-1 flex-col justify-between lg:items-center lg:justify-center px-5 pt-5 pb-7 sm:px-8 lg:p-12 relative z-10`}
      >
        {/* Mobile Top Navigation Controls */}
        <div className="lg:hidden flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={
              onBackToHome ||
              (() => {
                setIntroSlide(0);
                setShowMobileIntro(true);
              })
            }
            aria-label={lang === 'sw' ? 'Rudi' : 'Back'}
            className="w-10 h-10 rounded-full bg-white/[0.09] hover:bg-white/[0.16] border border-white/15 backdrop-blur-md flex items-center justify-center text-white shadow-[0_4px_14px_rgba(5,12,35,0.4)] cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setIntroSlide(0);
                setShowMobileIntro(true);
              }}
              aria-label={lang === 'sw' ? 'Utangulizi' : 'Intro'}
              className="p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-[#F5B800] cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'sw' ? 'en' : 'sw')}
              className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-white cursor-pointer whitespace-nowrap transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-[#F5B800]" />
              {lang === 'sw' ? 'SW / EN' : 'EN / SW'}
            </button>
          </div>
        </div>

        {/* Main Form Container */}
        <div className="w-full max-w-md mx-auto my-auto py-4 lg:rounded-3xl lg:bg-white/[0.06] lg:backdrop-blur-xl lg:border lg:border-white/15 lg:p-8 lg:shadow-[0_24px_64px_rgba(4,12,36,0.55)]">
          {/* Floating OILCOM Crest Emblem + Brand Title */}
          <div className="flex flex-col items-center text-center mb-5">
            <div className="relative flex items-center justify-center">
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-gradient-to-b from-[#3B82F6]/30 via-[#D92027]/15 to-[#F5B800]/20 blur-xl scale-110 pointer-events-none"
              />
              <OilcomCamelMark className="relative w-[76px] h-[76px] sm:w-20 sm:h-20 drop-shadow-[0_10px_24px_rgba(6,18,52,0.75)]" />
            </div>
            <span className="mt-2 font-display text-sm font-extrabold tracking-[0.16em] text-white">
              OILCOM
            </span>
          </div>

          {/* Two-Tone Display Headline */}
          <div className="text-center mb-6">
            <h2 className="font-display text-[28px] sm:text-3xl font-extrabold leading-[1.15] tracking-tight text-white">
              {mode === 'login' ? (
                lang === 'sw' ? (
                  <>
                    Ingia <span className="text-[#5B8DEF]">Kwenye</span>
                    <br />
                    <span className="text-[#5B8DEF]">Akaunti</span> Yako
                  </>
                ) : (
                  <>
                    Login <span className="text-[#5B8DEF]">To</span>
                    <br />
                    <span className="text-[#5B8DEF]">Your</span> Account
                  </>
                )
              ) : mode === 'register' ? (
                lang === 'sw' ? (
                  <>
                    Fungua <span className="text-[#5B8DEF]">Akaunti</span>
                    <br />
                    Yako
                  </>
                ) : (
                  <>
                    Create <span className="text-[#5B8DEF]">Your</span>
                    <br />
                    Account
                  </>
                )
              ) : lang === 'sw' ? (
                <>
                  Rejesha <span className="text-[#5B8DEF]">Nywila</span>
                  <br />
                  Yako
                </>
              ) : (
                <>
                  Reset <span className="text-[#5B8DEF]">Your</span>
                  <br />
                  Password
                </>
              )}
            </h2>
            <p className="mt-2 text-xs text-slate-300/75 max-w-xs mx-auto">
              {mode === 'login'
                ? lang === 'sw'
                  ? 'Ingia kwa usalama kuendelea na huduma za OILCOM.'
                  : 'Sign in securely to access your OILCOM account.'
                : mode === 'register'
                  ? lang === 'sw'
                    ? 'Jisajili bure kufurahia huduma za OILCOM Super App.'
                    : 'Register free to get started with OILCOM Super App.'
                  : t(lang, 'forgotSub')}
            </p>
          </div>

          {errorMsg && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-red-500/15 border border-red-400/35 text-xs text-red-200 text-center">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-blue-500/20 border border-blue-400/35 text-xs text-blue-100 text-center">
              {infoMsg}
            </div>
          )}

          {/* Glassmorphic Pill Form */}
          <form onSubmit={handleEmailAuth} className="space-y-3.5">
            {mode === 'register' && (
              <div className="relative">
                <User className="w-[18px] h-[18px] text-slate-300/80 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  autoComplete="name"
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={lang === 'sw' ? 'Jina Kamili' : 'Full Name'}
                  className="w-full pl-11 pr-4 py-3.5 rounded-full border border-white/15 bg-gradient-to-r from-white/[0.09] via-[#1B336B]/45 to-white/[0.07] text-sm text-white placeholder:text-slate-400 backdrop-blur-md shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/70"
                />
              </div>
            )}

            <div className="relative">
              <Mail className="w-[18px] h-[18px] text-slate-300/80 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                autoComplete="email"
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={lang === 'sw' ? 'Barua Pepe...' : 'Email...'}
                className="w-full pl-11 pr-4 py-3.5 rounded-full border border-white/15 bg-gradient-to-r from-white/[0.09] via-[#1B336B]/45 to-white/[0.07] text-sm text-white placeholder:text-slate-400 backdrop-blur-md shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/70"
              />
            </div>

            {mode !== 'forgot' && (
              <div className="relative">
                <Lock className="w-[18px] h-[18px] text-slate-300/80 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPass ? 'text' : 'password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={lang === 'sw' ? 'Nywila (Password)' : 'Password'}
                  className="w-full pl-11 pr-12 py-3.5 rounded-full border border-white/15 bg-gradient-to-r from-white/[0.09] via-[#1B336B]/45 to-white/[0.07] text-sm text-white placeholder:text-slate-400 backdrop-blur-md shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/70"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  aria-label="Toggle password visibility"
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300/80 hover:text-white cursor-pointer"
                >
                  {showPass ? (
                    <EyeOff className="w-[18px] h-[18px]" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" />
                  )}
                </button>
              </div>
            )}

            {mode === 'register' && (
              <div className="relative">
                <Lock className="w-[18px] h-[18px] text-slate-300/80 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showConfirmPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={
                    lang === 'sw' ? 'Thibitisha Nywila' : 'Confirm Password'
                  }
                  className="w-full pl-11 pr-12 py-3.5 rounded-full border border-white/15 bg-gradient-to-r from-white/[0.09] via-[#1B336B]/45 to-white/[0.07] text-sm text-white placeholder:text-slate-400 backdrop-blur-md shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/70"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPass(!showConfirmPass)}
                  aria-label="Toggle confirm password visibility"
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300/80 hover:text-white cursor-pointer"
                >
                  {showConfirmPass ? (
                    <EyeOff className="w-[18px] h-[18px]" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" />
                  )}
                </button>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex items-center justify-between gap-2 px-1 pt-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setInfoMsg('');
                    setMode('forgot');
                  }}
                  className="font-semibold text-[#FF5C63] hover:text-[#ff7a80] hover:underline cursor-pointer"
                >
                  {lang === 'sw' ? 'Sahau Nywila?' : 'Forgot Password?'}
                </button>
                <button
                  type="button"
                  onClick={() => setRememberMe((v) => !v)}
                  className="inline-flex items-center gap-2 text-slate-300 hover:text-white cursor-pointer"
                >
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center border transition-colors ${
                      rememberMe
                        ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                        : 'border-white/30 bg-white/10 text-transparent'
                    }`}
                  >
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                  <span>{lang === 'sw' ? 'Nikumbuke' : 'Remember me'}</span>
                </button>
              </div>
            )}

            {mode === 'register' && (
              <div className="px-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => setAcceptTerms((v) => !v)}
                  className="inline-flex items-center gap-2 text-xs text-slate-300 hover:text-white cursor-pointer text-left"
                >
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                      acceptTerms
                        ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                        : 'border-white/30 bg-white/10 text-transparent'
                    }`}
                  >
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                  <span>
                    {lang === 'sw' ? (
                      <>
                        Nakubali{' '}
                        <span className="text-[#22C55E] font-semibold">
                          Vigezo na Masharti
                        </span>{' '}
                        na{' '}
                        <span className="text-[#22C55E] font-semibold">
                          Sera ya Faragha
                        </span>
                      </>
                    ) : (
                      <>
                        Agree To The{' '}
                        <span className="text-[#22C55E] font-semibold">
                          Terms Of Use
                        </span>{' '}
                        And{' '}
                        <span className="text-[#22C55E] font-semibold">
                          Privacy Policy
                        </span>
                      </>
                    )}
                  </span>
                </button>
              </div>
            )}

            {/* Glowing Cobalt Primary CTA */}
            <button
              type="submit"
              disabled={busy || (mode === 'login' && lockRemainingSec > 0)}
              className="mt-1 w-full py-3.5 px-6 rounded-full bg-gradient-to-b from-[#1342A8] via-[#0B2A6F] to-[#061844] border border-blue-400/35 shadow-[0_10px_30px_rgba(19,66,168,0.6),inset_0_1px_1px_rgba(255,255,255,0.22)] text-white font-bold text-sm tracking-wide cursor-pointer hover:brightness-110 active:scale-[0.99] transition-all disabled:opacity-60"
            >
              {busy
                ? t(lang, 'loading')
                : mode === 'login' && lockRemainingSec > 0
                  ? lang === 'sw'
                    ? `Subiri sekunde ${lockRemainingSec}...`
                    : `Wait ${lockRemainingSec}s...`
                  : mode === 'login'
                    ? lang === 'sw'
                      ? 'Ingia'
                      : 'Login'
                    : mode === 'register'
                      ? lang === 'sw'
                        ? 'Jisajili'
                        : 'Sign Up'
                      : t(lang, 'sendReset')}
            </button>
          </form>

          {/* OR Divider */}
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/15" />
            <span className="text-[11px] font-bold tracking-widest text-slate-300/80 uppercase">
              {lang === 'sw' ? 'AU' : 'OR'}
            </span>
            <div className="h-px flex-1 bg-white/15" />
          </div>

          {/* Functional Google Sign-In Circle & Pill Action */}
          <div className="flex flex-col items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="inline-flex items-center justify-center gap-3 px-6 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-[#3B82F6]/45 shadow-[0_4px_20px_rgba(15,45,120,0.35)] text-sm font-semibold text-white transition-all cursor-pointer disabled:opacity-60"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{t(lang, 'continueWithGoogle')}</span>
            </button>
          </div>
        </div>

        {/* Bottom Mode Switch Footer */}
        <div className="pt-4 text-center text-xs text-slate-300/85">
          {mode === 'login' ? (
            <>
              <span>
                {lang === 'sw'
                  ? 'Huna akaunti? '
                  : "Don't have an account? "}
              </span>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setInfoMsg('');
                  setMode('register');
                }}
                className="font-bold text-[#22C55E] hover:text-[#4ADE80] hover:underline cursor-pointer"
              >
                {lang === 'sw' ? 'Jisajili' : 'Sign up'}
              </button>
            </>
          ) : (
            <>
              <span>
                {lang === 'sw'
                  ? 'Tayari una akaunti? '
                  : 'Already have an account? '}
              </span>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setInfoMsg('');
                  setMode('login');
                }}
                className="font-bold text-[#22C55E] hover:text-[#4ADE80] hover:underline cursor-pointer"
              >
                {lang === 'sw' ? 'Ingia' : 'Login'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
