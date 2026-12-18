"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { X, Mic, AlertCircle, CheckCircle, Clock, MapPin, Phone, Loader2, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  runTriage,
  evaluateFollowUp,
  getEmergencyClinic,
  type TriageResponse,
} from "@/services/triageService";

type Step = "idle" | "symptoms" | "questioning" | "decision" | "clinicPicker" | "slotPicker" | "confirmBooking" | "booked" | "emergency";

interface Clinic {
  id: string;
  name: string;
  address: string;
  phone: string;
  wait_status: "low" | "moderate" | "high";
  is_emergency_capable: boolean;
}

interface DoctorSlot {
  id: string;
  doctor_id: string;
  slot_date: string;
  slot_time: string;
  status: string;
  doctor_name: string;
  doctor_specialty: string;
}

interface BookingState {
  selectedClinic: Clinic | null;
  selectedSlot: DoctorSlot | null;
  patientName: string;
}

export function AITriageDrawer() {
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const [symptoms, setSymptoms] = useState("");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [triageResponse, setTriageResponse] = useState<TriageResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [slots, setSlots] = useState<DoctorSlot[]>([]);
  const [booking, setBooking] = useState<BookingState>({
    selectedClinic: null,
    selectedSlot: null,
    patientName: "",
  });
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const symptomsRef = useRef<HTMLTextAreaElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);

  // Load clinics on mount
  useEffect(() => {
    loadClinics();
  }, []);

  // Focus symptoms textarea when step changes to symptoms
  useEffect(() => {
    if (step === "symptoms") {
      setTimeout(() => symptomsRef.current?.focus(), 100);
    }
  }, [step]);

  // Scroll to latest question
  useEffect(() => {
    if (step === "questioning" && questionRef.current) {
      questionRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [step, currentQuestionIndex]);

  const loadClinics = async () => {
    const { data, error } = await supabase
      .from("clinics")
      .select("id, name, address, phone, wait_status, is_emergency_capable")
      .order("wait_status", { ascending: true });
    if (!error && data) setClinics(data as Clinic[]);
  };

  const loadSlots = async (clinicId: string) => {
    const { data, error } = await supabase
      .from("doctor_slots")
      .select(`
        id,
        doctor_id,
        slot_date,
        slot_time,
        status,
        doctors!inner(name, specialty)
      `)
      .eq("doctors.clinic_id", clinicId)
      .eq("status", "open")
      .order("slot_date", { ascending: true })
      .order("slot_time", { ascending: true });
    if (!error && data) {
      setSlots(
        data.map((s) => ({
          id: s.id,
          doctor_id: s.doctor_id,
          slot_date: s.slot_date,
          slot_time: s.slot_time,
          status: s.status,
          doctor_name: (s.doctors as any).name,
          doctor_specialty: (s.doctors as any).specialty,
        }))
      );
    }
  };

  const handleStartTriage = useCallback(async () => {
    if (!symptoms.trim()) return;
    setIsLoading(true);
    setError(null);

    const response = runTriage({ symptoms, client_user_id: null });
    setTriageResponse(response);

    if (response.isUrgent) {
      setStep("emergency");
    } else if (response.isComplete) {
      setStep("clinicPicker");
    } else {
      setStep("questioning");
      setCurrentQuestionIndex(0);
    }
    setIsLoading(false);
  }, [symptoms]);

  const handleAnswerQuestion = useCallback(async (answer: string) => {
    if (!answer.trim()) return;
    setIsLoading(true);
    setError(null);

    const question = triageResponse?.nextQuestion || "";
    setAnswers((prev) => ({ ...prev, [question]: answer }));

    const response = evaluateFollowUp(answer, currentQuestionIndex);
    setTriageResponse(response);

    if (response.isUrgent) {
      setStep("emergency");
    } else if (response.isComplete) {
      setStep("clinicPicker");
    } else {
      setCurrentQuestionIndex((i) => i + 1);
    }
    setIsLoading(false);
  }, [triageResponse]);

  const handleClinicSelect = useCallback(async (clinic: Clinic) => {
    setBooking((prev) => ({ ...prev, selectedClinic: clinic, selectedSlot: null }));
    await loadSlots(clinic.id);
    setStep("slotPicker");
  }, []);

  const handleSlotSelect = useCallback((slot: DoctorSlot) => {
    setBooking((prev) => ({ ...prev, selectedSlot: slot }));
    setStep("confirmBooking");
  }, []);

  const handleConfirmBooking = useCallback(async () => {
    if (!booking.selectedSlot || !booking.patientName.trim()) return;
    setIsLoading(true);
    setError(null);

    // Get current user (may be null for guests)
    const { data: { user } } = await supabase.auth.getUser();

    const { data, error } = await supabase.rpc("book_doctor_slot", {
      p_slot_id: booking.selectedSlot.id,
      p_patient_name: booking.patientName.trim(),
      p_client_user_id: user?.id ?? null,
    });

    if (error) {
      setError(error.message);
      setIsLoading(false);
      return;
    }

    const result = data?.[0];
    if (result?.booked) {
      setStep("booked");
    } else {
      setError(result?.message || "Booking failed. Please try another slot.");
    }
    setIsLoading(false);
  }, [booking.selectedSlot, booking.patientName]);

  const handleReset = useCallback(() => {
    setStep("idle");
    setSymptoms("");
    setAnswers({});
    setCurrentQuestionIndex(0);
    setTriageResponse(null);
    setError(null);
    setBooking({ selectedClinic: null, selectedSlot: null, patientName: "" });
    setShowAuthPrompt(false);
  }, []);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    // Keep state so user can resume; or reset if preferred
  }, []);

  const getWaitStatusColor = (status: string) => {
    switch (status) {
      case "low": return "bg-emerald-100 text-emerald-800";
      case "moderate": return "bg-amber-100 text-amber-800";
      case "high": return "bg-red-100 text-red-800";
      default: return "bg-slate-100 text-slate-800";
    }
  };

  const formatTime = (time: string) => {
    const [h, m] = time.split(":");
    const hour = parseInt(h, 10);
    const ampm = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${m} ${ampm}`;
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 z-50 rounded-2xl bg-[#15803D] p-4 shadow-xl shadow-green-900/20 transition hover:bg-green-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-green-500/50"
        aria-label="Open AI Triage Assistant"
      >
        <svg className="h-7 w-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end md:justify-center pb-[env(safe-area-inset-bottom)]">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/30 backdrop-blur-sm transition-opacity"
        onClick={handleClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <div className="relative w-full max-w-md md:max-w-lg h-[90vh] md:h-[85vh] bg-white rounded-t-3xl shadow-2xl flex flex-col overflow-hidden animate-slide-up">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 sticky top-0 bg-white/95 backdrop-blur z-10">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-[#15803D]">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <span className="font-bold text-slate-900">AI Triage Assistant</span>
          </div>
          <button
            onClick={handleClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 transition"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Safety Badge */}
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>No Diagnosis • Safe Routing</span>
          </div>
        </div>

        {/* Auth Prompt */}
        {showAuthPrompt && (
          <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-3">
            <div className="flex items-center justify-between text-sm text-emerald-800">
              <span>Please log in to book appointments</span>
              <button
                onClick={() => { setShowAuthPrompt(false); handleClose(); }}
                className="text-emerald-700 font-semibold hover:underline"
              >
                Log In
              </button>
            </div>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Step: Idle / Welcome */}
          {step === "idle" && (
            <div className="space-y-4 text-center py-8">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-100 text-[#15803D]">
                <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
              </div>
              <h3 className="text-xl font-extrabold text-slate-900">How can I help?</h3>
              <p className="text-slate-600">Share your symptoms and I'll guide you to the right care — safely and securely.</p>
              <button
                onClick={() => setStep("symptoms")}
                className="mx-auto w-full min-h-12 rounded-xl bg-[#15803D] px-5 py-3 font-bold text-white transition hover:bg-green-800"
              >
                Start Triage
              </button>
            </div>
          )}

          {/* Step: Share Symptoms */}
          {step === "symptoms" && (
            <div className="space-y-4">
              <h3 className="text-lg font-bold text-slate-900">Step 1: Share Your Symptoms</h3>
              <p className="text-sm text-slate-600">Type or speak what you're experiencing. I'll ask follow-up questions to assess urgency.</p>
              <textarea
                ref={symptomsRef}
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                placeholder="e.g., I've had a fever and cough for two days..."
                className="field-input min-h-[100px] resize-none"
                rows={4}
                aria-label="Describe your symptoms"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
                    if (!SpeechRecognition) { setError("Voice input is not supported in this browser. Please type your symptoms."); return; }
                    const recognition = new SpeechRecognition();
                    recognition.lang = "en-IN";
                    recognition.onresult = (event: any) => setSymptoms(event.results[0][0].transcript);
                    recognition.start();
                  }}
                  className="flex-1 min-h-12 rounded-xl border border-slate-200 bg-white px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
                  disabled={isLoading}
                >
                  <Mic className="h-5 w-5 mr-2" />
                  Speak
                </button>
                <button
                  onClick={handleStartTriage}
                  disabled={isLoading || !symptoms.trim()}
                  className="flex-1 min-h-12 rounded-xl bg-[#15803D] px-5 py-3 font-bold text-white transition hover:bg-green-800 disabled:opacity-60"
                >
                  {isLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto" /> : "Continue"}
                </button>
              </div>
            </div>
          )}

          {/* Step: Questioning (one at a time) */}
          {step === "questioning" && triageResponse && (
            <div className="space-y-4" ref={questionRef}>
              <div className="flex items-center justify-between text-sm text-slate-500">
                <span>Question {currentQuestionIndex + 1}</span>
                <span className="font-medium text-slate-700">Assessing severity...</span>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-4 border border-emerald-100">
                <p className="font-semibold text-slate-900">{triageResponse.nextQuestion}</p>
              </div>
              <textarea
                placeholder="Your answer..."
                className="field-input min-h-[80px] resize-none"
                rows={3}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleAnswerQuestion(e.currentTarget.value);
                    e.currentTarget.value = "";
                  }
                }}
                aria-label="Answer the follow-up question"
              />
              <button
                onClick={() => {
                  const ta = document.querySelector('textarea[placeholder="Your answer..."]') as HTMLTextAreaElement;
                  if (ta) handleAnswerQuestion(ta.value);
                }}
                disabled={isLoading}
                className="w-full min-h-12 rounded-xl bg-[#15803D] px-5 py-3 font-bold text-white transition hover:bg-green-800 disabled:opacity-60"
              >
                {isLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto" /> : "Submit Answer"}
              </button>
            </div>
          )}

          {/* Step: Emergency Decision */}
          {step === "emergency" && (
            <div className="space-y-4 border-2 border-red-300 rounded-2xl bg-red-50 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600">
                  <AlertCircle className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-red-900">Urgent Signs Detected</h3>
                  <p className="mt-1 text-sm text-red-700">Based on your responses, this may require immediate emergency care.</p>
                </div>
              </div>
              <div className="rounded-xl bg-red-100 p-3">
                <p className="font-bold text-red-900">Call Emergency Services Now:</p>
                <div className="mt-2 flex gap-4 text-lg font-extrabold text-red-800">
                  <span>112</span>
                  <span>108</span>
                </div>
              </div>
              {(() => {
                const clinic = clinics.find((item) => item.wait_status === "low" && item.is_emergency_capable)
                  ?? clinics.find((item) => item.is_emergency_capable)
                  ?? getEmergencyClinic();
                if (clinic) {
                  return (
                    <div className="rounded-xl bg-white p-4 border border-red-200">
                      <p className="font-semibold text-slate-900">Nearest Low-Wait Emergency-Capable Clinic:</p>
                      <div className="mt-2 space-y-1 text-sm text-slate-700">
                        <div className="flex items-center gap-2"><MapPin className="h-4 w-4 text-red-600" />{clinic.address}</div>
                        <div className="flex items-center gap-2"><Phone className="h-4 w-4 text-red-600" />{clinic.phone}</div>
                        <div className="flex items-center gap-2"><Clock className="h-4 w-4 text-emerald-600" />Wait status: <span className="font-medium capitalize">{clinic.wait_status}</span></div>
                      </div>
                    </div>
                  );
                }
                return null;
              })()}
              <button
                onClick={handleReset}
                className="w-full min-h-12 rounded-xl border border-red-300 bg-white px-5 py-3 font-bold text-red-700 transition hover:bg-red-50"
              >
                Start Over
              </button>
            </div>
          )}

          {/* Step: Clinic Picker (Routine) */}
          {step === "clinicPicker" && (
            <div className="space-y-4">
              <h3 className="text-lg font-bold text-slate-900">Step 2: Choose a Clinic</h3>
              <p className="text-sm text-slate-600">No urgent signs detected. Pick a clinic to see available slots.</p>
              {clinics.length === 0 ? (
                <p className="text-slate-500 text-center py-8">Loading clinics...</p>
              ) : (
                <div className="space-y-2">
                  {clinics.map((clinic) => (
                    <button
                      key={clinic.id}
                      onClick={() => handleClinicSelect(clinic)}
                      className="w-full text-left rounded-xl border border-slate-200 bg-white p-4 transition hover:border-emerald-300 hover:bg-emerald-50"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">{clinic.name}</p>
                          <p className="text-sm text-slate-600 mt-0.5">{clinic.address}</p>
                          <div className="mt-2 flex items-center gap-3 text-xs text-slate-500">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${getWaitStatusColor(clinic.wait_status)}`}>
                              <Clock className="h-3 w-3" /> {clinic.wait_status} wait
                            </span>
                            {clinic.is_emergency_capable && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                                Emergency Capable
                              </span>
                            )}
                          </div>
                        </div>
                        <ChevronRight className="h-5 w-5 text-slate-400 mt-1" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
              <button
                onClick={() => setStep("symptoms")}
                className="w-full min-h-12 rounded-xl border border-slate-200 bg-white px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Back to Symptoms
              </button>
            </div>
          )}

          {/* Step: Slot Picker */}
          {step === "slotPicker" && booking.selectedClinic && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-slate-900">Step 3: Pick a Time Slot</h3>
                <button
                  onClick={() => setStep("clinicPicker")}
                  className="text-sm text-emerald-700 font-semibold hover:underline"
                >
                  Change Clinic
                </button>
              </div>
              <p className="text-sm text-slate-600">Available slots at {booking.selectedClinic.name}:</p>
              {slots.length === 0 ? (
                <div className="rounded-xl bg-slate-50 p-8 text-center text-slate-500">
                  No open slots available for today.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {slots.map((slot) => (
                    <button
                      key={slot.id}
                      onClick={() => handleSlotSelect(slot)}
                      className="w-full text-left rounded-xl border border-slate-200 bg-white p-4 transition hover:border-emerald-300 hover:bg-emerald-50"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">{slot.doctor_name} — {slot.doctor_specialty}</p>
                          <p className="text-sm text-slate-600 mt-0.5">{formatTime(slot.slot_time)}</p>
                        </div>
                        <ChevronRight className="h-5 w-5 text-slate-400" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
              <button
                onClick={() => setStep("clinicPicker")}
                className="w-full min-h-12 rounded-xl border border-slate-200 bg-white px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Back to Clinics
              </button>
            </div>
          )}

          {/* Step: Confirm Booking */}
          {step === "confirmBooking" && booking.selectedSlot && booking.selectedClinic && (
            <div className="space-y-4">
              <h3 className="text-lg font-bold text-slate-900">Step 4: Confirm Booking</h3>
              <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-4">
                <p className="font-semibold text-slate-900">{booking.selectedClinic.name}</p>
                <p className="text-sm text-slate-600 mt-1">{booking.selectedSlot.doctor_name} — {booking.selectedSlot.doctor_specialty}</p>
                <p className="text-sm text-slate-600 mt-1">{formatTime(booking.selectedSlot.slot_time)}</p>
              </div>
              <div className="field-label">
                <label htmlFor="patientName" className="text-sm font-semibold text-slate-700">Your Name</label>
                <input
                  id="patientName"
                  type="text"
                  value={booking.patientName}
                  onChange={(e) => setBooking((prev) => ({ ...prev, patientName: e.target.value }))}
                  placeholder="Enter your name"
                  className="field-input"
                  autoComplete="name"
                />
              </div>
              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700" role="alert">
                  {error}
                </div>
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => setStep("slotPicker")}
                  className="flex-1 min-h-12 rounded-xl border border-slate-200 bg-white px-5 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Back
                </button>
                <button
                  onClick={handleConfirmBooking}
                  disabled={isLoading || !booking.patientName.trim()}
                  className="flex-1 min-h-12 rounded-xl bg-[#15803D] px-5 py-3 font-bold text-white transition hover:bg-green-800 disabled:opacity-60"
                >
                  {isLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto" /> : "Confirm & Book"}
                </button>
              </div>
            </div>
          )}

          {/* Step: Booked Confirmation */}
          {step === "booked" && (
            <div className="space-y-4 text-center py-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle className="h-8 w-8" />
              </div>
              <h3 className="text-xl font-extrabold text-slate-900">Auto-Booked</h3>
              <p className="text-slate-600">Zero desk wait. The clinic clerk will call your name.</p>
              <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-4 text-left">
                <p className="font-semibold text-slate-900">{booking.selectedClinic?.name}</p>
                <p className="text-sm text-slate-600 mt-1">{booking.selectedSlot?.doctor_name} — {booking.selectedSlot?.doctor_specialty}</p>
                <p className="text-sm text-slate-600 mt-1">{booking.selectedSlot ? formatTime(booking.selectedSlot.slot_time) : ""}</p>
                <p className="text-sm text-slate-600 mt-1">Patient: {booking.patientName}</p>
              </div>
              <button
                onClick={handleReset}
                className="w-full min-h-12 rounded-xl bg-[#15803D] px-5 py-3 font-bold text-white transition hover:bg-green-800"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
