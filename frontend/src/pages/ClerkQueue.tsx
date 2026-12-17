"use client";

import { useState, useEffect, useCallback } from "react";
import { ChevronDown, User, Clock, AlertCircle, CheckCircle, XCircle, Loader2, Plus, Minus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface Doctor {
  id: string;
  clinic_id: string;
  name: string;
  specialty: string;
  is_on_leave: boolean;
  delay_minutes: number;
}

interface Slot {
  id: string;
  doctor_id: string;
  slot_date: string;
  slot_time: string;
  status: "open" | "booked" | "walk_in" | "blocked";
  booked_by_type: "ai" | "clerk" | null;
  patient_name: string | null;
  client_user_id: string | null;
  queue_status: "waiting" | "called" | "completed";
  doctor_name: string;
  doctor_specialty: string;
}

interface Clinic {
  id: string;
  name: string;
}

export default function ClerkQueue() {
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedClinicId, setSelectedClinicId] = useState<string>("");
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [callingSlotId, setCallingSlotId] = useState<string | null>(null);
  const [togglingDoctorId, setTogglingDoctorId] = useState<string | null>(null);
  const [updatingSlotId, setUpdatingSlotId] = useState<string | null>(null);

  // Load clinics on mount
  useEffect(() => {
    loadClinics();
  }, []);

  // Load doctors when clinic changes
  useEffect(() => {
    if (selectedClinicId) {
      loadDoctors(selectedClinicId);
    } else {
      setDoctors([]);
      setSlots([]);
      setSelectedDoctorId("");
    }
  }, [selectedClinicId]);

  // Load slots when doctor changes
  useEffect(() => {
    if (selectedDoctorId) {
      loadSlots(selectedDoctorId);
    } else {
      setSlots([]);
    }
  }, [selectedDoctorId]);

  const loadClinics = async () => {
    const { data, error } = await supabase
      .from("clinics")
      .select("id, name")
      .order("name");
    if (!error && data) setClinics(data as Clinic[]);
  };

  const loadDoctors = async (clinicId: string) => {
    const { data, error } = await supabase
      .from("doctors")
      .select("id, clinic_id, name, specialty, is_on_leave, delay_minutes")
      .eq("clinic_id", clinicId)
      .order("name");
    if (!error && data) setDoctors(data as Doctor[]);
  };

  const loadSlots = async (doctorId: string) => {
    setIsLoading(true);
    const { data, error } = await supabase
      .from("doctor_slots")
      .select(`
        id,
        doctor_id,
        slot_date,
        slot_time,
        status,
        booked_by_type,
        patient_name,
        client_user_id,
        queue_status,
        doctors!inner(name, specialty)
      `)
      .eq("doctor_id", doctorId)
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
          booked_by_type: s.booked_by_type,
          patient_name: s.patient_name,
          client_user_id: s.client_user_id,
          queue_status: s.queue_status,
          doctor_name: (s.doctors as any).name,
          doctor_specialty: (s.doctors as any).specialty,
        }))
      );
    }
    setIsLoading(false);
  };

  const handleToggleLeave = async (doctor: Doctor) => {
    setTogglingDoctorId(doctor.id);
    const { error } = await supabase
      .from("doctors")
      .update({ is_on_leave: !doctor.is_on_leave })
      .eq("id", doctor.id);
    if (error) setError(error.message);
    else {
      setDoctors((prev) =>
        prev.map((d) => (d.id === doctor.id ? { ...d, is_on_leave: !d.is_on_leave } : d))
      );
    }
    setTogglingDoctorId(null);
  };

  const handleAdjustDelay = async (doctor: Doctor, delta: number) => {
    setTogglingDoctorId(doctor.id);
    const newDelay = Math.max(0, doctor.delay_minutes + delta);
    const { error } = await supabase
      .from("doctors")
      .update({ delay_minutes: newDelay })
      .eq("id", doctor.id);
    if (error) setError(error.message);
    else {
      setDoctors((prev) =>
        prev.map((d) => (d.id === doctor.id ? { ...d, delay_minutes: newDelay } : d))
      );
    }
    setTogglingDoctorId(null);
  };

  const handleUpdateSlotStatus = async (slot: Slot, newStatus: Slot["status"]) => {
    setUpdatingSlotId(slot.id);
    const { error } = await supabase
      .from("doctor_slots")
      .update({ status: newStatus })
      .eq("id", slot.id);
    if (error) setError(error.message);
    else {
      setSlots((prev) =>
        prev.map((s) => (s.id === slot.id ? { ...s, status: newStatus } : s))
      );
    }
    setUpdatingSlotId(null);
  };

  const handleCallNext = async (slot: Slot) => {
    setCallingSlotId(slot.id);
    const { data, error } = await supabase.rpc("call_next_patient", {
      p_slot_id: slot.id,
    });
    if (error) setError(error.message);
    else {
      const result = data?.[0];
      if (result?.queue_status === "called") {
        setSlots((prev) =>
          prev.map((s) => (s.id === slot.id ? { ...s, queue_status: "called" } : s))
        );
      }
    }
    setCallingSlotId(null);
  };

  const formatTime = (time: string) => {
    const [h, m] = time.split(":");
    const hour = parseInt(h, 10);
    const ampm = hour >= 12 ? "PM" : "AM";
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${m} ${ampm}`;
  };

  const getStatusBadge = (status: Slot["status"]) => {
    switch (status) {
      case "open":
        return "bg-emerald-100 text-emerald-800";
      case "booked":
        return "bg-blue-100 text-blue-800";
      case "walk_in":
        return "bg-amber-100 text-amber-800";
      case "blocked":
        return "bg-slate-100 text-slate-800";
    }
  };

  const getQueueStatusBadge = (status: Slot["queue_status"]) => {
    switch (status) {
      case "waiting":
        return "bg-emerald-100 text-emerald-800";
      case "called":
        return "bg-blue-100 text-blue-800";
      case "completed":
        return "bg-slate-100 text-slate-800";
    }
  };

  const filteredSlots = slots.filter((s) => s.status !== "open" || s.queue_status === "waiting");

  return (
    <div className="min-h-dvh bg-[#FAFAF9] pb-[env(safe-area-inset-bottom)]">
      <header className="border-b border-emerald-100 bg-white/85 backdrop-blur sticky top-0 z-40">
        <div className="mx-auto flex min-h-[64px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
          <h1 className="text-xl font-extrabold text-slate-900">Clinic Clerk Dashboard</h1>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
              <User className="h-3 w-3" /> Per-Doctor Isolated Queues
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8">
        {error && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 flex items-center justify-between" role="alert">
            {error}
            <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700">×</button>
          </div>
        )}

        {/* Clinic Selector */}
        <div className="mb-6 rounded-2xl bg-white p-4 shadow-sm border border-slate-100">
          <label className="block text-sm font-semibold text-slate-700 mb-2">Select Clinic</label>
          <select
            value={selectedClinicId}
            onChange={(e) => setSelectedClinicId(e.target.value)}
            className="field-input w-full max-w-xs"
          >
            <option value="">Choose a clinic...</option>
            {clinics.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {/* Doctor Selector + Controls */}
        {selectedClinicId && doctors.length > 0 && (
          <div className="mb-6 rounded-2xl bg-white p-4 shadow-sm border border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex-1">
                <label className="block text-sm font-semibold text-slate-700 mb-2">Select Doctor</label>
                <select
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(e.target.value)}
                  className="field-input w-full max-w-xs"
                >
                  <option value="">Choose a doctor...</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} — {d.specialty}
                    </option>
                  ))}
                </select>
              </div>

              {selectedDoctorId && (
                <div className="flex flex-wrap items-center gap-3">
                  {(() => {
                    const doctor = doctors.find((d) => d.id === selectedDoctorId);
                    if (!doctor) return null;
                    return (
                      <div className="flex items-center gap-3">
                        {/* Leave Toggle */}
                        <button
                          onClick={() => handleToggleLeave(doctor)}
                          disabled={togglingDoctorId === doctor.id}
                          className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                            doctor.is_on_leave
                              ? "bg-red-100 text-red-700 hover:bg-red-200"
                              : "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                          }`}
                        >
                          {doctor.is_on_leave ? (
                            <>
                              <XCircle className="h-4 w-4" /> On Leave
                            </>
                          ) : (
                            <>
                              <CheckCircle className="h-4 w-4" /> Available
                            </>
                          )}
                        </button>

                        {/* Delay Controls */}
                        <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                          <span className="text-sm text-slate-600">Delay:</span>
                          <button
                            onClick={() => handleAdjustDelay(doctor, -5)}
                            disabled={togglingDoctorId === doctor.id || doctor.delay_minutes <= 0}
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                            aria-label="Decrease delay"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="w-12 text-center font-bold text-slate-900">
                            {doctor.delay_minutes} min
                          </span>
                          <button
                            onClick={() => handleAdjustDelay(doctor, 5)}
                            disabled={togglingDoctorId === doctor.id}
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                            aria-label="Increase delay"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Queue Table */}
        {selectedDoctorId && (
          <div className="rounded-2xl bg-white shadow-sm border border-slate-100 overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3 bg-slate-50">
              <h2 className="font-bold text-slate-900">
                {(() => {
                  const d = doctors.find((doc) => doc.id === selectedDoctorId);
                  return d ? `${d.name} — ${d.specialty} Queue` : "Queue";
                })()}
              </h2>
            </div>

            {isLoading ? (
              <div className="p-8 text-center text-slate-500">
                <Loader2 className="h-8 w-8 animate-spin mx-auto text-[#15803D]" />
                <p className="mt-2">Loading queue...</p>
              </div>
            ) : filteredSlots.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                <Clock className="h-12 w-12 mx-auto text-slate-300" />
                <p className="mt-2">No booked or walk-in patients in queue.</p>
                <p className="text-sm">Open slots are not shown here.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-left text-xs font-semibold text-slate-600 uppercase tracking-wider">
                      <th className="px-4 py-3">Time</th>
                      <th className="px-4 py-3">Patient</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Queue</th>
                      <th className="px-4 py-3">Booked By</th>
                      <th className="px-4 py-3 w-32">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSlots.map((slot) => (
                      <tr key={slot.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                          {formatTime(slot.slot_time)}
                        </td>
                        <td className="px-4 py-3">
                          <div>
                            <p className="font-medium text-slate-900">
                              {slot.patient_name || "—"}
                            </p>
                            {slot.client_user_id && (
                              <p className="text-xs text-slate-500">Client ID: {slot.client_user_id.slice(0, 8)}...</p>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${getStatusBadge(slot.status)}`}>
                            {slot.status.replace("_", " ")}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${getQueueStatusBadge(slot.queue_status)}`}>
                            {slot.queue_status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-slate-600">
                          {slot.booked_by_type === "ai" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">AI</span>
                          ) : slot.booked_by_type === "clerk" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Clerk</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            {/* Call Next Patient */}
                            {slot.queue_status === "waiting" && (
                              <button
                                onClick={() => handleCallNext(slot)}
                                disabled={callingSlotId === slot.id}
                                className="min-h-10 rounded-xl bg-[#15803D] px-3 py-2 text-xs font-bold text-white transition hover:bg-green-800 disabled:opacity-60 flex items-center gap-1"
                              >
                                {callingSlotId === slot.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <>
                                    <AlertCircle className="h-3.5 w-3.5" />
                                    Call
                                  </>
                                )}
                              </button>
                            )}

                            {/* Status Dropdown for Clerk Actions */}
                            <div className="relative">
                              <button
                                className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 flex items-center gap-1"
                              >
                                <ChevronDown className="h-3.5 w-3.5" />
                              </button>
                              <div className="absolute right-0 top-full mt-1 rounded-xl bg-white border border-slate-200 shadow-lg py-1 min-w-[140px] z-10">
                                <button
                                  onClick={() => handleUpdateSlotStatus(slot, "walk_in")}
                                  disabled={updatingSlotId === slot.id || slot.status === "walk_in"}
                                  className="w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                >
                                  Mark Walk-In
                                </button>
                                <button
                                  onClick={() => handleUpdateSlotStatus(slot, "blocked")}
                                  disabled={updatingSlotId === slot.id || slot.status === "blocked"}
                                  className="w-full text-left px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                >
                                  Block Slot
                                </button>
                                <button
                                  onClick={() => handleUpdateSlotStatus(slot, "open")}
                                  disabled={updatingSlotId === slot.id || slot.status === "open"}
                                  className="w-full text-left px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                                >
                                  Reopen Slot
                                </button>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {!selectedClinicId && (
          <div className="rounded-2xl bg-white p-8 text-center border border-slate-100">
            <Clock className="h-16 w-16 mx-auto text-slate-300" />
            <h3 className="mt-4 text-lg font-bold text-slate-900">Select a clinic to begin</h3>
            <p className="mt-1 text-slate-500">Choose a clinic above to view doctor queues and manage patients.</p>
          </div>
        )}

        {selectedClinicId && !selectedDoctorId && doctors.length > 0 && (
          <div className="rounded-2xl bg-white p-8 text-center border border-slate-100">
            <User className="h-16 w-16 mx-auto text-slate-300" />
            <h3 className="mt-4 text-lg font-bold text-slate-900">Select a doctor</h3>
            <p className="mt-1 text-slate-500">Choose a doctor above to view their isolated queue.</p>
          </div>
        )}

        {selectedClinicId && doctors.length === 0 && (
          <div className="rounded-2xl bg-white p-8 text-center border border-slate-100">
            <AlertCircle className="h-16 w-16 mx-auto text-amber-400" />
            <h3 className="mt-4 text-lg font-bold text-slate-900">No doctors in this clinic</h3>
            <p className="mt-1 text-slate-500">Add doctors to this clinic to manage their queues.</p>
          </div>
        )}
      </main>
    </div>
  );
}
