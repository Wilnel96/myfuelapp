import { useState, useEffect } from 'react';
import { Camera, AlertCircle, CheckCircle, ArrowLeft, Package } from 'lucide-react';
import BarcodeScanner from './BarcodeScanner';
import VoiceInput from './VoiceInput';
import { supabase } from '../lib/supabase';

interface Vehicle {
  id: string;
  registration_number: string;
  make: string;
  model: string;
  license_disk_expiry: string;
  vin_number?: string;
  license_code_required?: string;
  prdp_required?: boolean;
  prdp_categories?: string[];
  initial_odometer_reading?: number;
  last_service_date?: string | null;
  service_interval_km?: number | null;
  last_service_km_reading?: number | null;
  next_service_km?: number | null;
}

interface Trailer {
  id: string;
  registration_number: string;
  description: string | null;
  gvm_weight: number;
}

interface DrawVehicleProps {
  organizationId: string;
  driverId: string;
  onBack: () => void;
}

export default function DrawVehicle({ organizationId, driverId, onBack }: DrawVehicleProps) {
  const [step, setStep] = useState<'scan' | 'select-trailer' | 'confirm-trailer-license-warning' | 'enter-odometer' | 'confirm-mismatch' | 'confirm-license-warning' | 'confirm-prdp-warning' | 'confirm-unreturned-vehicle'>('scan');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [filteredVehicles, setFilteredVehicles] = useState<Vehicle[]>([]);
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [odometerReading, setOdometerReading] = useState('');
  const [tripDescription, setTripDescription] = useState('');
  const [expectedOdometer, setExpectedOdometer] = useState<number | null>(null);
  const [isFirstDraw, setIsFirstDraw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [success, setSuccess] = useState(false);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [odometerMismatch, setOdometerMismatch] = useState(false);
  const [licenseWarning, setLicenseWarning] = useState(false);
  const [prdpWarning, setPrdpWarning] = useState(false);
  const [driverLicenseCode, setDriverLicenseCode] = useState<string>('');
  const [driverPrdpCategories, setDriverPrdpCategories] = useState<string[]>([]);
  const [missingPrdpCategories, setMissingPrdpCategories] = useState<string[]>([]);
  const [unreturnedVehicleWarning, setUnreturnedVehicleWarning] = useState(false);
  const [previousDriverInfo, setPreviousDriverInfo] = useState<{ name: string; daysUnreturned: number; lastDrawDate: string; tripDetails: string } | null>(null);
  const [requireLicenseScan, setRequireLicenseScan] = useState(false);
  const [vehicleIdentifiedByScan, setVehicleIdentifiedByScan] = useState(false);
  const [currentlyDrawnVehicle, setCurrentlyDrawnVehicle] = useState<string | null>(null);

  const [availableTrailers, setAvailableTrailers] = useState<Trailer[]>([]);
  const [selectedTrailer, setSelectedTrailer] = useState<Trailer | null>(null);
  const [trailerWarning, setTrailerWarning] = useState(false);
  const [pendingTrailer, setPendingTrailer] = useState<Trailer | null>(null);
  const [serviceOverdueWarning, setServiceOverdueWarning] = useState(false);
  const [serviceOverdueInfo, setServiceOverdueInfo] = useState<{ lastServiceKm: number; nextServiceKm: number; lastServiceDate: string | null } | null>(null);
  const nowLocal = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  };
  const [drawDateTime, setDrawDateTime] = useState(nowLocal);

  useEffect(() => {
    loadVehicles();
    getCurrentLocation();
    loadDriverLicenseCode();
    checkAnyActiveDrawing(driverId)
      .then(setCurrentlyDrawnVehicle)
      .catch(() => setCurrentlyDrawnVehicle(null));
  }, []);
  useEffect(() => {
    if (vehicleSearch.trim() === '') {
      setFilteredVehicles(vehicles);
    } else {
      const searchLower = vehicleSearch.toLowerCase();
      const filtered = vehicles.filter(v =>
        v.registration_number.toLowerCase().includes(searchLower) ||
        `${v.make} ${v.model}`.toLowerCase().includes(searchLower)
      );
      setFilteredVehicles(filtered);
    }
  }, [vehicleSearch, vehicles]);

  const loadDriverLicenseCode = async () => {
    const { data: driver } = await supabase
      .from('drivers')
      .select('license_type, has_prdp, prdp_type, require_license_scan')
      .eq('id', driverId)
      .maybeSingle();

    if (driver) {
      setDriverLicenseCode(driver.license_type || 'Code B');
      setRequireLicenseScan(driver.require_license_scan ?? false);

      if (driver.has_prdp && driver.prdp_type) {
        setDriverPrdpCategories([driver.prdp_type]);
      } else {
        setDriverPrdpCategories([]);
      }
    }
  };

  const getCurrentLocation = () => {
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        },
        (error) => {
          console.error('Location error:', error);
        }
      );
    }
  };

  const loadVehicles = async () => {
    const { data } = await supabase
      .from('vehicles')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('status', 'active')
      .order('registration_number');

    if (data) {
      setVehicles(data);
      setFilteredVehicles(data);
    }
  };

  const handleScanStart = () => {
    setShowBarcodeScanner(true);
  };

  const handleBarcodeScan = async (barcodeData: string) => {
    setShowBarcodeScanner(false);
    setError('');
    setWarning('');

    const anyDrawnVehicle = await checkAnyActiveDrawing(driverId);
    if (anyDrawnVehicle) {
      setError(`You already have a vehicle drawn (${anyDrawnVehicle}). Please return it before drawing another vehicle.`);
      return;
    }

    const result = await findVehicleByLicenseDisk(barcodeData);
    if (!result) {
      setError(`Vehicle not found. "${barcodeData.trim()}" does not match any active vehicle. Please use the dropdown below to select the vehicle manually.`);
      return;
    }
    if ('errorMessage' in result) {
      setError(result.errorMessage);
      return;
    }
    // Note: findVehicleByLicenseDisk may have set a non-blocking warning via setError for
    // manual entry with a stale expiry date — don't clear it here.

    const { vehicle } = result;

    const hasActiveDrawing = await checkActiveDrawing(vehicle.id, driverId);
    if (hasActiveDrawing) {
      setError('This vehicle is already drawn by you. Please return it before drawing again.');
      return;
    }

    setSelectedVehicle(vehicle);
    setVehicleIdentifiedByScan(true);

    // Check if vehicle was not returned by another driver
    const unreturnedCheck = await checkUnreturnedByOtherDriver(vehicle.id);
    if (unreturnedCheck?.hasUnreturnedDraw) {
      setPreviousDriverInfo({
        name: unreturnedCheck.driverName,
        daysUnreturned: unreturnedCheck.daysUnreturned,
        lastDrawDate: unreturnedCheck.lastDrawDate,
        tripDetails: unreturnedCheck.tripDetails
      });
      setUnreturnedVehicleWarning(true);
      setStep('confirm-unreturned-vehicle');
      return;
    }

    // Check if vehicle is overdue for service
    if (await checkServiceOverdue(vehicle)) {
      return;
    }

    // Check if driver's license qualifies for this vehicle
    const isQualified = await checkDriverLicenseQualifies(driverId, vehicle);
    if (!isQualified) {
      setLicenseWarning(true);
      setStep('confirm-license-warning');
      return;
    }

    setLicenseWarning(false);

    // Check if driver's PrDP qualifies for this vehicle
    const hasPrdp = checkDriverPrdpQualifies(vehicle);
    if (!hasPrdp) {
      setPrdpWarning(true);
      setStep('confirm-prdp-warning');
      return;
    }

    setPrdpWarning(false);
    await loadExpectedOdometer(vehicle.id);
    goToOdometer();
  };

  // All paths to enter-odometer go through here so scan enforcement is centralised
  const goToOdometer = () => {
    if (!vehicleIdentifiedByScan && selectedVehicle) {
      // Log an exception whenever a vehicle is drawn without a license disk scan
      // Fire-and-forget: non-critical, must not block navigation.
      // Don't chain .catch on the query builder itself — it isn't a thenable.
      (async () => {
        const { error: insertErr } = await supabase.from('vehicle_exceptions').insert({
          vehicle_id: selectedVehicle.id,
          driver_id: driverId,
          organization_id: organizationId,
          exception_type: 'license_disk_not_scanned',
          description: `Vehicle ${selectedVehicle.registration_number} drawn via manual selection without license disk scan verification.`,
          expected_value: 'License disk scan',
          actual_value: 'Manual entry — disk not scanned',
          resolved: false,
        });
        if (insertErr) console.error('license_disk_not_scanned exception not logged:', insertErr);
      })();
      setVehicleIdentifiedByScan(true);
    }

    // Advance immediately — load trailers in the background, don't block navigation
    setSelectedTrailer(null);
    setAvailableTrailers([]);
    setStep('enter-odometer');

    // Check if the organization has any active trailers (non-blocking)
    (async () => {
      const { data: trailers } = await supabase
        .from('trailers')
        .select('id, registration_number, description, gvm_weight')
        .eq('organization_id', organizationId)
        .eq('status', 'active')
        .is('deleted_at', null)
        .order('registration_number');
      if (trailers && trailers.length > 0) {
        setAvailableTrailers(trailers);
        setStep('select-trailer');
      }
    })().catch(() => {/* trailer lookup failed — stay on enter-odometer */});
  };

  const checkTrailerLicenseQualifies = async (trailer: Trailer): Promise<boolean> => {
    const { data, error } = await supabase
      .rpc('check_driver_trailer_license_qualifies', {
        p_driver_license_code: driverLicenseCode || 'Code B',
        p_trailer_gvm_weight: trailer.gvm_weight,
      });

    if (error) {
      console.error('Error checking trailer license qualification:', error);
      return false;
    }

    return data === true;
  };

  const handleTrailerSelected = async (trailer: Trailer | null) => {
    if (!trailer) {
      setSelectedTrailer(null);
      setStep('enter-odometer');
      return;
    }

    const qualifies = await checkTrailerLicenseQualifies(trailer);
    if (!qualifies) {
      setPendingTrailer(trailer);
      setTrailerWarning(true);
      setStep('confirm-trailer-license-warning');
    } else {
      setSelectedTrailer(trailer);
      setTrailerWarning(false);
      setStep('enter-odometer');
    }
  };

  const loadExpectedOdometer = async (vehicleId: string) => {
    const [{ data: lastReturn }, { data: lastLogbook }] = await Promise.all([
      supabase
        .from('vehicle_transactions')
        .select('odometer_reading')
        .eq('vehicle_id', vehicleId)
        .eq('transaction_type', 'return')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('trip_logbook_entries')
        .select('closing_km')
        .eq('vehicle_id', vehicleId)
        .order('closing_km', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const returnOdo = lastReturn?.odometer_reading ?? null;
    const logbookOdo = lastLogbook?.closing_km ?? null;

    // Use whichever is higher — the logbook may have a more recent closing km
    // than the return transaction (e.g. when a return was auto-closed with the
    // opening odometer instead of the actual closing reading).
    const bestOdo = [returnOdo, logbookOdo].filter(v => v != null).sort((a, b) => b! - a!)[0] as number | undefined;

    if (bestOdo != null) {
      setExpectedOdometer(bestOdo);
      setIsFirstDraw(false);
    } else {
      const { data: vehicle } = await supabase
        .from('vehicles')
        .select('initial_odometer_reading')
        .eq('id', vehicleId)
        .maybeSingle();

      if (vehicle?.initial_odometer_reading) {
        setExpectedOdometer(vehicle.initial_odometer_reading);
        setIsFirstDraw(true);
      } else {
        setExpectedOdometer(null);
        setIsFirstDraw(false);
      }
    }
  };

  const checkActiveDrawing = async (vehicleId: string, driverId: string): Promise<boolean> => {
    const { data } = await supabase
      .from('vehicle_transactions')
      .select('id')
      .eq('vehicle_id', vehicleId)
      .eq('driver_id', driverId)
      .eq('transaction_type', 'draw')
      .is('related_transaction_id', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!data) return false;

    const { data: returnTransaction } = await supabase
      .from('vehicle_transactions')
      .select('id')
      .eq('related_transaction_id', data.id)
      .eq('transaction_type', 'return')
      .maybeSingle();

    return !returnTransaction;
  };

  const checkAnyActiveDrawing = async (driverId: string): Promise<string | null> => {
    // Fetch all draws and all returns for this driver in parallel (2 queries instead of N+1)
    const [{ data: draws }, { data: returns }] = await Promise.all([
      supabase
        .from('vehicle_transactions')
        .select('id, vehicles!inner(registration_number)')
        .eq('driver_id', driverId)
        .eq('transaction_type', 'draw')
        .order('created_at', { ascending: false }),
      supabase
        .from('vehicle_transactions')
        .select('related_transaction_id')
        .eq('driver_id', driverId)
        .eq('transaction_type', 'return')
        .not('related_transaction_id', 'is', null),
    ]);

    if (!draws || draws.length === 0) return null;

    const returnedDrawIds = new Set((returns || []).map(r => r.related_transaction_id));
    const unreturnedDraw = draws.find(d => !returnedDrawIds.has(d.id));
    return unreturnedDraw ? (unreturnedDraw.vehicles as any).registration_number : null;
  };

  const checkUnreturnedByOtherDriver = async (vehicleId: string): Promise<{ hasUnreturnedDraw: boolean; driverName: string; daysUnreturned: number; lastDrawDate: string; tripDetails: string } | null> => {
    // Fetch all draws and all returns for this vehicle in parallel (2 queries instead of N+1)
    const [{ data: draws }, { data: returns }] = await Promise.all([
      supabase
        .from('vehicle_transactions')
        .select('id, driver_id, created_at, trip_description, odometer_reading, location')
        .eq('vehicle_id', vehicleId)
        .eq('transaction_type', 'draw')
        .order('created_at', { ascending: false }),
      supabase
        .from('vehicle_transactions')
        .select('related_transaction_id')
        .eq('vehicle_id', vehicleId)
        .eq('transaction_type', 'return')
        .not('related_transaction_id', 'is', null),
    ]);

    if (!draws || draws.length === 0) return null;

    const returnedDrawIds = new Set((returns || []).map(r => r.related_transaction_id));

    // Find the most recent draw that has no corresponding return
    const lastDraw = draws.find(d => !returnedDrawIds.has(d.id));
    if (!lastDraw) return null;

    const { data: driver } = await supabase
      .from('drivers')
      .select('first_name, surname')
      .eq('id', lastDraw.driver_id)
      .maybeSingle();

    if (!driver) return null;

    const drawDate = new Date(lastDraw.created_at);
    const today = new Date();
    const daysUnreturned = Math.floor((today.getTime() - drawDate.getTime()) / (1000 * 60 * 60 * 24));

    const tripBits: string[] = [];
    if (lastDraw.trip_description) tripBits.push(`trip described as "${lastDraw.trip_description}"`);
    if (lastDraw.odometer_reading != null) tripBits.push(`odometer recorded as ${lastDraw.odometer_reading.toLocaleString()} km`);
    if (lastDraw.location) tripBits.push(`location recorded as ${lastDraw.location}`);
    const tripDetails = tripBits.length > 0 ? tripBits.join('; ') : 'no trip details were recorded';

    return {
      hasUnreturnedDraw: true,
      driverName: `${driver.first_name} ${driver.surname}`,
      daysUnreturned,
      lastDrawDate: drawDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      tripDetails
    };
  };

  const checkServiceOverdue = async (vehicle: Vehicle): Promise<boolean> => {
    const nextServiceKm = vehicle.next_service_km;
    const lastServiceKm = vehicle.last_service_km_reading ?? 0;
    const lastServiceDate = vehicle.last_service_date ?? null;

    if (!nextServiceKm || nextServiceKm <= 0) return false;

    // Get the current odometer reading: latest return transaction, logbook closing_km, or initial odometer
    let currentOdometer = vehicle.initial_odometer_reading ?? 0;

    const [{ data: lastReturn }, { data: lastLogbook }] = await Promise.all([
      supabase
        .from('vehicle_transactions')
        .select('odometer_reading')
        .eq('vehicle_id', vehicle.id)
        .eq('transaction_type', 'return')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('trip_logbook_entries')
        .select('closing_km')
        .eq('vehicle_id', vehicle.id)
        .order('closing_km', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const returnOdo = lastReturn?.odometer_reading ?? null;
    const logbookOdo = lastLogbook?.closing_km ?? null;
    const bestOdo = [returnOdo, logbookOdo].filter(v => v != null).sort((a, b) => b! - a!)[0] as number | undefined;

    if (bestOdo != null) {
      currentOdometer = bestOdo;
    }

    if (currentOdometer >= nextServiceKm) {
      setServiceOverdueInfo({ lastServiceKm, nextServiceKm, lastServiceDate });
      setServiceOverdueWarning(true);
      setStep('confirm-service-overdue');
      return true;
    }

    return false;
  };

  const checkDriverLicenseQualifies = async (driverId: string, vehicle: Vehicle): Promise<boolean> => {
    // Use already-loaded license code when available; fall back to DB only if not yet set
    let licenseCode = driverLicenseCode;
    if (!licenseCode) {
      const { data: driver } = await supabase
        .from('drivers')
        .select('license_type')
        .eq('id', driverId)
        .maybeSingle();

      if (!driver) {
        console.error('checkDriverLicenseQualifies: Driver not found');
        return false;
      }
      licenseCode = driver.license_type || 'Code B';
      setDriverLicenseCode(licenseCode);
    }

    const vehicleLicenseRequired = vehicle.license_code_required || 'Code B';

    console.log('Checking license qualification:', {
      driver_id: driverId,
      vehicle_id: vehicle.id,
      vehicle_reg: vehicle.registration_number,
      driver_license: licenseCode,
      vehicle_requires: vehicleLicenseRequired
    });

    // Call the database function to check if driver qualifies
    const { data, error } = await supabase
      .rpc('check_driver_license_qualifies', {
        p_driver_license_code: licenseCode,
        p_vehicle_license_required: vehicleLicenseRequired
      });

    if (error) {
      console.error('Error checking license qualification:', error);
      return false;
    }

    const isQualified = data === true;
    console.log('License qualification result:', isQualified);

    return isQualified;
  };

  const checkDriverPrdpQualifies = (vehicle: Vehicle): boolean => {
    if (!vehicle.prdp_required) {
      return true;
    }

    const requiredCategories = vehicle.prdp_categories || [];

    if (requiredCategories.length === 0) {
      return true;
    }

    const missing: string[] = [];
    for (const requiredCategory of requiredCategories) {
      if (!driverPrdpCategories.includes(requiredCategory)) {
        missing.push(requiredCategory);
      }
    }

    if (missing.length > 0) {
      setMissingPrdpCategories(missing);
      return false;
    }

    return true;
  };

  const isLicenseExpired = (vehicle: Vehicle): boolean => {
    const expiryDate = new Date(vehicle.license_disk_expiry);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    expiryDate.setHours(0, 0, 0, 0);
    return expiryDate < today;
  };

  // Try to extract an expiry date from scanned PDF417 barcode data.
  // SA license disk barcodes encode dates in various positions as YYYYMMDD or DDMMYYYY.
  const extractExpiryFromBarcode = (barcodeData: string): Date | null => {
    const fields = barcodeData.split('%');
    const datePattern8 = /^\d{8}$/;
    for (const field of fields) {
      const clean = field.trim();
      if (!datePattern8.test(clean)) continue;
      // Try YYYYMMDD
      const yyyymmdd = new Date(`${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`);
      if (!isNaN(yyyymmdd.getTime()) && yyyymmdd.getFullYear() > 2020) return yyyymmdd;
      // Try DDMMYYYY
      const ddmmyyyy = new Date(`${clean.slice(4, 8)}-${clean.slice(2, 4)}-${clean.slice(0, 2)}`);
      if (!isNaN(ddmmyyyy.getTime()) && ddmmyyyy.getFullYear() > 2020) return ddmmyyyy;
    }
    return null;
  };

  // When a barcode scan returns a newer expiry date than what's stored, update the DB record.
  const syncExpiryFromBarcode = async (vehicle: Vehicle, barcodeData: string) => {
    const scannedExpiry = extractExpiryFromBarcode(barcodeData);
    if (!scannedExpiry) return;
    const storedExpiry = new Date(vehicle.license_disk_expiry);
    if (scannedExpiry > storedExpiry) {
      const isoDate = scannedExpiry.toISOString().split('T')[0];
      await supabase
        .from('vehicles')
        .update({ license_disk_expiry: isoDate })
        .eq('id', vehicle.id);
      // Update the local state so the UI reflects the new date
      setVehicles(prev => prev.map(v => v.id === vehicle.id ? { ...v, license_disk_expiry: isoDate } : v));
    }
  };

  const findVehicleByLicenseDisk = async (barcodeData: string): Promise<{ vehicle: Vehicle } | { errorMessage: string } | null> => {
    const cleanInput = barcodeData.trim().toUpperCase().replace(/\s+/g, '').replace(/-/g, '');

    // Detect whether this is a scanned PDF417 barcode or a manual registration entry.
    // PDF417 data is always longer than any registration number and typically contains
    // multiple fields. Any input over 20 chars is treated as a barcode scan.
    const isActualBarcodeScan = barcodeData.length > 20;

    // For actual barcode scans: verify the stored expiry. Also try to auto-update if
    // the barcode contains a newer date (handles renewals without manual data entry).
    const checkBarcodeMatch = async (vehicle: Vehicle): Promise<{ vehicle: Vehicle } | { errorMessage: string }> => {
      await syncExpiryFromBarcode(vehicle, barcodeData);
      // Re-read expiry after potential update
      const { data: fresh } = await supabase.from('vehicles').select('license_disk_expiry').eq('id', vehicle.id).maybeSingle();
      const expiry = fresh?.license_disk_expiry ?? vehicle.license_disk_expiry;
      const expiryDate = new Date(expiry);
      const today = new Date(); today.setHours(0, 0, 0, 0); expiryDate.setHours(0, 0, 0, 0);
      if (expiryDate < today) {
        const fmt = expiryDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        return { errorMessage: `License disk for ${vehicle.registration_number} expired ${fmt}. Please renew and update the system.` };
      }
      return { vehicle: { ...vehicle, license_disk_expiry: expiry } };
    };

    // For manual entry: allow the draw even if the stored date is outdated — the driver
    // can see the physical disk. Warn if the stored record appears expired so an admin
    // can update it, but do not block the draw.
    const checkManualMatch = (vehicle: Vehicle): { vehicle: Vehicle } => {
      if (isLicenseExpired(vehicle)) {
        const fmt = new Date(vehicle.license_disk_expiry).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        setWarning(`The license disk expiry date in the system (${fmt}) may be outdated — the physical disk on the vehicle takes precedence. Please ask your fleet manager to update the expiry date.`);
      }
      return { vehicle };
    };

    // Always query DB fresh so we don't rely on potentially stale closure state
    const { data: dbVehicles } = await supabase
      .from('vehicles')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('status', 'active');

    const vehiclePool = dbVehicles ?? vehicles;

    if (isActualBarcodeScan) {
      // Split on common PDF417 field separators: %, |, newline, tab, ^
      const barcodeFields = barcodeData.split(/[%|\n\r\t^]+/);
      const normalised = barcodeFields
        .map(f => f.trim().toUpperCase().replace(/\s+/g, '').replace(/-/g, ''))
        .filter(f => f.length >= 2);

      for (const vehicle of vehiclePool) {
        const vehicleReg = vehicle.registration_number.toUpperCase().replace(/\s+/g, '').replace(/-/g, '');
        // Exact field match
        if (normalised.some(f => f === vehicleReg)) return checkBarcodeMatch(vehicle);
        // Substring match (registration may be embedded in a longer field)
        if (normalised.some(f => f.includes(vehicleReg) || vehicleReg.includes(f) && f.length >= 5))
          return checkBarcodeMatch(vehicle);
      }

      // Broad substring search: does any vehicle reg appear anywhere in the full barcode?
      const barcodeUpper = barcodeData.toUpperCase().replace(/\s+/g, '');
      for (const vehicle of vehiclePool) {
        const vehicleReg = vehicle.registration_number.toUpperCase().replace(/\s+/g, '').replace(/-/g, '');
        if (barcodeUpper.includes(vehicleReg)) return checkBarcodeMatch(vehicle);
      }

      return null;
    }

    // Manual registration entry — direct match
    for (const vehicle of vehiclePool) {
      const vehicleReg = vehicle.registration_number.toUpperCase().replace(/\s+/g, '').replace(/-/g, '');
      if (cleanInput === vehicleReg) return checkManualMatch(vehicle);
    }

    return null;
  };

  const handleOdometerCheck = () => {
    if (!odometerReading || !selectedVehicle) return;

    const actualOdometer = parseInt(odometerReading);

    if (expectedOdometer !== null && Math.abs(actualOdometer - expectedOdometer) > 5) {
      setOdometerMismatch(true);
      setStep('confirm-mismatch');
    } else {
      handleSubmit(false, licenseWarning, prdpWarning, unreturnedVehicleWarning, trailerWarning, serviceOverdueWarning);
    }
  };

  const handleSubmit = async (logOdometerException: boolean, logLicenseException: boolean = false, logPrdpException: boolean = false, logUnreturnedException: boolean = false, logTrailerException: boolean = false, logServiceException: boolean = false) => {
    if (!odometerReading || !selectedVehicle) return;

    console.log('handleSubmit called with:', {
      logOdometerException,
      logLicenseException,
      logPrdpException,
      licenseWarningState: licenseWarning,
      prdpWarningState: prdpWarning,
      driverLicenseCode,
      vehicleLicenseRequired: selectedVehicle.license_code_required,
      vehiclePrdpRequired: selectedVehicle.prdp_required,
      vehiclePrdpCategories: selectedVehicle.prdp_categories
    });

    setError('');
    setLoading(true);

    const chosenDrawTime = new Date(drawDateTime);
    if (isNaN(chosenDrawTime.getTime())) {
      setError('Please provide a valid draw date and time.');
      setLoading(false);
      return;
    }
    if (chosenDrawTime.getTime() > Date.now()) {
      setError('The draw date and time cannot be in the future.');
      setLoading(false);
      return;
    }

    try {
      // The draw cannot be dated before the vehicle's most recent return
      const { data: lastReturnForVehicle } = await supabase
        .from('vehicle_transactions')
        .select('created_at')
        .eq('vehicle_id', selectedVehicle.id)
        .eq('transaction_type', 'return')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (lastReturnForVehicle && chosenDrawTime.getTime() < new Date(lastReturnForVehicle.created_at).getTime()) {
        setError(`The draw date and time cannot be before the vehicle's last return (${new Date(lastReturnForVehicle.created_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}).`);
        setLoading(false);
        return;
      }

      if (logUnreturnedException && previousDriverInfo) {
        const { error: closeError } = await supabase.rpc('close_unreturned_vehicle_draw', {
          p_vehicle_id: selectedVehicle.id,
          p_odometer: parseInt(odometerReading),
        });

        if (closeError) {
          console.error('Failed to close previous unreturned draw:', closeError);
          throw new Error(`Could not close the previous driver's unreturned draw: ${closeError.message}`);
        }
      }

      const { data: transaction, error: insertError } = await supabase
        .from('vehicle_transactions')
        .insert({
          organization_id: organizationId,
          vehicle_id: selectedVehicle.id,
          driver_id: driverId,
          transaction_type: 'draw',
          odometer_reading: parseInt(odometerReading),
          location: location ? `${location.lat},${location.lng}` : 'Unknown',
          trip_description: tripDescription.trim() || null,
          trailer_id: selectedTrailer?.id || null,
          created_at: chosenDrawTime.toISOString(),
        })
        .select()
        .single();

      if (insertError) throw insertError;

      // Exception: the draw was recorded with a date/time other than now (driver backfilled it)
      if (Math.abs(Date.now() - chosenDrawTime.getTime()) > 60000) {
        const delayHours = ((Date.now() - chosenDrawTime.getTime()) / (1000 * 60 * 60)).toFixed(1);
        const chosenDisplay = chosenDrawTime.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        const nowDisplay = new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        const { error: drawDateExceptionError } = await supabase
          .from('vehicle_exceptions')
          .insert({
            vehicle_id: selectedVehicle.id,
            driver_id: driverId,
            organization_id: organizationId,
            exception_type: 'draw_datetime_changed',
            description: `Driver recorded the vehicle draw with a changed date/time for ${selectedVehicle.registration_number}. Entered draw time: ${chosenDisplay} (${delayHours} hours before it was recorded). System time at capture: ${nowDisplay}. Odometer recorded: ${parseInt(odometerReading).toLocaleString()} km.`,
            expected_value: `Draw recorded at system time: ${nowDisplay}`,
            actual_value: `Draw recorded as: ${chosenDisplay}`,
            transaction_id: transaction.id,
            resolved: false,
          });
        if (drawDateExceptionError) {
          console.error('Failed to log draw date/time exception:', drawDateExceptionError);
        }
      }

      if (logOdometerException && expectedOdometer !== null) {
        console.log('Attempting to log odometer exception:', {
          driver_id: driverId,
          vehicle_id: selectedVehicle.id,
          organization_id: organizationId,
          expected_odometer: expectedOdometer,
          actual_odometer: odometerReading
        });

        const { error: exceptionError } = await supabase
          .from('vehicle_exceptions')
          .insert({
            vehicle_id: selectedVehicle.id,
            driver_id: driverId,
            organization_id: organizationId,
            exception_type: 'odometer_mismatch',
            description: `Odometer reading mismatch detected during vehicle draw. Expected ${expectedOdometer} km based on last return, but driver reported ${odometerReading} km.`,
            expected_value: expectedOdometer.toString(),
            actual_value: odometerReading,
            transaction_id: transaction.id,
            resolved: false,
          });

        if (exceptionError) {
          console.error('FAILED to log odometer exception:', exceptionError);
          setError(`Warning: Vehicle drawn but odometer exception logging failed: ${exceptionError.message}`);
        } else {
          console.log('Odometer exception logged successfully');
        }
      }

      if (logLicenseException) {
        const requiredLicense = selectedVehicle.license_code_required || 'Code B';
        console.log('Attempting to log license exception:', {
          driver_id: driverId,
          vehicle_id: selectedVehicle.id,
          organization_id: organizationId,
          driver_license: driverLicenseCode,
          required_license: requiredLicense
        });

        const { error: exceptionError } = await supabase
          .from('vehicle_exceptions')
          .insert({
            vehicle_id: selectedVehicle.id,
            driver_id: driverId,
            organization_id: organizationId,
            exception_type: 'unauthorized_license',
            description: `Driver does not have the required license to drive this vehicle. Driver has ${driverLicenseCode}, but vehicle requires ${requiredLicense}.`,
            expected_value: requiredLicense,
            actual_value: driverLicenseCode,
            transaction_id: transaction.id,
            resolved: false,
          });

        if (exceptionError) {
          console.error('FAILED to log license exception:', exceptionError);
          setError(`Warning: Vehicle drawn but exception logging failed: ${exceptionError.message}`);
        } else {
          console.log('License exception logged successfully');
        }
      }

      if (logPrdpException && selectedVehicle.prdp_required) {
        const requiredCategories = selectedVehicle.prdp_categories || [];
        const driverCategories = driverPrdpCategories.join(', ') || 'None';
        console.log('Attempting to log PrDP exception:', {
          driver_id: driverId,
          vehicle_id: selectedVehicle.id,
          organization_id: organizationId,
          driver_prdp: driverCategories,
          required_prdp: requiredCategories,
          missing_prdp: missingPrdpCategories
        });

        const { error: exceptionError } = await supabase
          .from('vehicle_exceptions')
          .insert({
            vehicle_id: selectedVehicle.id,
            driver_id: driverId,
            organization_id: organizationId,
            exception_type: 'unauthorized_prdp',
            description: `Driver does not have the required Professional Driving Permit (PrDP) to drive this vehicle. Driver has ${driverCategories}, but vehicle requires ${requiredCategories.join(', ')}. Missing: ${missingPrdpCategories.join(', ')}.`,
            expected_value: requiredCategories.join(', '),
            actual_value: driverCategories,
            transaction_id: transaction.id,
            resolved: false,
          });

        if (exceptionError) {
          console.error('FAILED to log PrDP exception:', exceptionError);
          setError(`Warning: Vehicle drawn but PrDP exception logging failed: ${exceptionError.message}`);
        } else {
          console.log('PrDP exception logged successfully');
        }
      }

      if (logTrailerException && selectedTrailer) {
        const { error: trailerExceptionError } = await supabase
          .from('vehicle_exceptions')
          .insert({
            vehicle_id: selectedVehicle.id,
            driver_id: driverId,
            organization_id: organizationId,
            exception_type: 'unauthorized_trailer_license',
            description: `Driver does not have the required license to tow trailer ${selectedTrailer.registration_number} (${selectedTrailer.gvm_weight} kg GVM). Driver has ${driverLicenseCode}, but towing a trailer over 750 kg requires Code EB or higher.`,
            expected_value: selectedTrailer.gvm_weight > 750 ? 'Code EB or higher' : 'Code B or higher',
            actual_value: driverLicenseCode,
            transaction_id: transaction.id,
            resolved: false,
          });

        if (trailerExceptionError) {
          console.error('FAILED to log trailer license exception:', trailerExceptionError);
        }
      }

      if (logUnreturnedException && previousDriverInfo) {
        console.log('Attempting to log unreturned vehicle exception:', {
          driver_id: driverId,
          vehicle_id: selectedVehicle.id,
          organization_id: organizationId,
          previous_driver: previousDriverInfo.name,
          days_unreturned: previousDriverInfo.daysUnreturned,
          last_draw_date: previousDriverInfo.lastDrawDate
        });

        const { error: exceptionError } = await supabase
          .from('vehicle_exceptions')
          .insert({
            vehicle_id: selectedVehicle.id,
            driver_id: driverId,
            organization_id: organizationId,
            exception_type: 'not_returned_by_previous_driver',
            description: `Vehicle was drawn by ${previousDriverInfo.name} on ${previousDriverInfo.lastDrawDate} (${previousDriverInfo.daysUnreturned} days ago) and was never returned. Previous driver's recorded draw details: ${previousDriverInfo.tripDetails}. New driver proceeded to draw the vehicle anyway.`,
            expected_value: 'Vehicle should be returned before next draw',
            actual_value: `Vehicle drawn without return by ${previousDriverInfo.name}. ${previousDriverInfo.tripDetails}`,
            transaction_id: transaction.id,
            resolved: false,
          });

        if (exceptionError) {
          console.error('FAILED to log unreturned vehicle exception:', exceptionError);
          setError(`Warning: Vehicle drawn but unreturned exception logging failed: ${exceptionError.message}`);
        } else {
          console.log('Unreturned vehicle exception logged successfully; PDF report emailed via exception trigger');
        }
      }

      if (serviceOverdueWarning && serviceOverdueInfo) {
        const currentOdo = parseInt(odometerReading);
        const kmOverdue = currentOdo - serviceOverdueInfo.nextServiceKm;
        const { error: exceptionError } = await supabase
          .from('vehicle_exceptions')
          .insert({
            vehicle_id: selectedVehicle.id,
            driver_id: driverId,
            organization_id: organizationId,
            exception_type: 'service_overdue',
            description: `Vehicle drawn despite being overdue for service. Last serviced at ${serviceOverdueInfo.lastServiceKm.toLocaleString()} km, next service due at ${serviceOverdueInfo.nextServiceKm.toLocaleString()} km, current odometer ${currentOdo.toLocaleString()} km. Vehicle is ${kmOverdue.toLocaleString()} km past service interval.`,
            expected_value: serviceOverdueInfo.nextServiceKm.toString(),
            actual_value: currentOdo.toString(),
            transaction_id: transaction.id,
            resolved: false,
          });

        if (exceptionError) {
          console.error('FAILED to log service overdue exception:', exceptionError);
        } else {
          console.log('Service overdue exception logged successfully');

          // Send exception email to main user and vehicle user
          const { data: driver } = await supabase
            .from('drivers')
            .select('first_name, surname')
            .eq('id', driverId)
            .maybeSingle();

          const driverName = driver ? `${driver.first_name} ${driver.surname}` : 'Unknown driver';

          try {
            await supabase.functions.invoke('send-service-exception-email', {
              body: {
                organization_id: organizationId,
                vehicle_id: selectedVehicle.id,
                driver_id: driverId,
                vehicle_registration: selectedVehicle.registration_number,
                vehicle_make: selectedVehicle.make,
                vehicle_model: selectedVehicle.model,
                driver_name: driverName,
                last_service_km: serviceOverdueInfo.lastServiceKm,
                next_service_km: serviceOverdueInfo.nextServiceKm,
                current_odometer: currentOdo,
                last_service_date: serviceOverdueInfo.lastServiceDate,
              },
            });
            console.log('Service overdue email sent successfully');
          } catch (emailErr) {
            console.error('Failed to send service overdue email:', emailErr);
          }
        }
      }

      console.log('[handleSubmit] All operations completed, setting success=true');
      setSuccess(true);
    } catch (err: any) {
      console.error('[handleSubmit] CAUGHT ERROR:', err);
      const errorMessage = err.message || 'Failed to draw vehicle';

      if (errorMessage.includes('already drawn out') || errorMessage.includes('not been returned')) {
        setError(`This vehicle is already drawn out by another driver and has not been returned. Please return the vehicle first or select a different vehicle.`);
      } else {
        setError(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setStep('scan');
    setSelectedVehicle(null);
    setOdometerReading('');
    setExpectedOdometer(null);
    setIsFirstDraw(false);
    setDrawDateTime(nowLocal());
    setOdometerMismatch(false);
    setLicenseWarning(false);
    setPrdpWarning(false);
    setMissingPrdpCategories([]);
    setUnreturnedVehicleWarning(false);
    setPreviousDriverInfo(null);
    setSuccess(false);
    setError('');
    setWarning('');
    setVehicleIdentifiedByScan(false);
    setShowVerificationScanner(false);
    setSelectedTrailer(null);
    setTrailerWarning(false);
    setPendingTrailer(null);
    setAvailableTrailers([]);
    setServiceOverdueWarning(false);
    setServiceOverdueInfo(null);
    onBack();
  };

  if (showBarcodeScanner) {
    return (
      <BarcodeScanner
        label="Scan License Disk Barcode"
        onScan={handleBarcodeScan}
        onCancel={() => setShowBarcodeScanner(false)}
      />
    );
  }

  if (success) {
    return (
      <div className="min-h-screen bg-green-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-lg p-8 text-center max-w-md w-full">
          <CheckCircle className="w-16 h-16 text-green-600 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Vehicle Drawn Successfully!</h2>
          <p className="text-gray-600 mb-2">Vehicle: {selectedVehicle?.registration_number}</p>
          <p className="text-gray-600 mb-6">Odometer: {parseInt(odometerReading).toLocaleString()} km</p>
          <button
            onClick={onBack}
            className="w-full bg-green-600 text-white py-3 rounded-lg font-semibold hover:bg-green-700 transition-colors"
          >
            OK
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-blue-600 text-white p-4 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="hover:bg-blue-700 p-2 rounded-lg transition-colors">
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div>
            <h1 className="text-xl font-bold">Draw Vehicle</h1>
            <p className="text-sm text-blue-100">Check Out a Vehicle</p>
          </div>
        </div>
      </div>

      <div className="p-4 max-w-2xl mx-auto">
        {warning && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <p className="text-amber-800 text-sm">{warning}</p>
          </div>
        )}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
            <p className="text-red-800 text-sm">{error}</p>
          </div>
        )}

        {step === 'scan' && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Select Vehicle</h2>
            <p className="text-gray-600 mb-6">Scan the license disk barcode or manually select a vehicle.</p>

            {currentlyDrawnVehicle && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-amber-900">
                    Vehicle currently drawn: {currentlyDrawnVehicle}
                  </p>
                  <p className="text-xs text-amber-700 mt-1">
                    You already have this vehicle out. It must be returned before another vehicle can be drawn.
                  </p>
                </div>
              </div>
            )}

            {selectedVehicle && (
              <div className="bg-green-50 rounded-lg p-4 mb-6">
                <p className="text-sm text-green-900 font-medium">Vehicle Selected:</p>
                <p className="text-lg font-bold text-green-900">{selectedVehicle.registration_number}</p>
                <p className="text-sm text-green-700">{selectedVehicle.make} {selectedVehicle.model}</p>
                <p className="text-xs text-green-600 mt-2">
                  License Expires: {new Date(selectedVehicle.license_disk_expiry).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                </p>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Search Vehicles</label>
                <input
                  type="text"
                  value={vehicleSearch}
                  onChange={(e) => setVehicleSearch(e.target.value)}
                  placeholder="Search by registration or make/model..."
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent mb-4"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Manual Selection
                  {filteredVehicles.length !== vehicles.length && (
                    <span className="ml-2 text-xs text-gray-500">
                      ({filteredVehicles.length} of {vehicles.length})
                    </span>
                  )}
                </label>
                <select
                  value={selectedVehicle?.id || ''}
                  onChange={async (e) => {
                    const vehicle = vehicles.find(v => v.id === e.target.value);
                    if (!vehicle) {
                      setSelectedVehicle(null);
                      return;
                    }

                    setError('');
                    setLoading(true);
                    try {
                      const [anyDrawnVehicle, hasActiveDrawing] = await Promise.all([
                        checkAnyActiveDrawing(driverId),
                        checkActiveDrawing(vehicle.id, driverId),
                        loadExpectedOdometer(vehicle.id),
                      ]);
                      if (anyDrawnVehicle) {
                        setError(`You already have a vehicle drawn (${anyDrawnVehicle}). Please return it before drawing another vehicle.`);
                        setSelectedVehicle(null);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                        return;
                      }
                      if (hasActiveDrawing) {
                        setError('This vehicle is already drawn by you. Please return it before drawing again.');
                        setSelectedVehicle(null);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                        return;
                      }

                      setSelectedVehicle(vehicle);

                      // Check if vehicle was not returned by another driver
                      const unreturnedCheck = await checkUnreturnedByOtherDriver(vehicle.id);
                      if (unreturnedCheck?.hasUnreturnedDraw) {
                        setPreviousDriverInfo({
                          name: unreturnedCheck.driverName,
                          daysUnreturned: unreturnedCheck.daysUnreturned,
                          lastDrawDate: unreturnedCheck.lastDrawDate,
                          tripDetails: unreturnedCheck.tripDetails
                        });
                        setUnreturnedVehicleWarning(true);
                        setStep('confirm-unreturned-vehicle');
                        return;
                      }
                      setUnreturnedVehicleWarning(false);
                      setPreviousDriverInfo(null);
                    } catch (err: any) {
                      setError(err.message || 'Failed to select vehicle. Please try again.');
                      setSelectedVehicle(null);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="w-full border-2 border-gray-300 rounded-lg px-4 py-4 text-base bg-white appearance-none cursor-pointer focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                  style={{ fontSize: '16px', minHeight: '50px' }}
                >
                  <option value="">Select Vehicle by Registration</option>
                  {filteredVehicles.map((vehicle) => (
                    <option key={vehicle.id} value={vehicle.id}>
                      {vehicle.registration_number} - {vehicle.make} {vehicle.model}
                    </option>
                  ))}
                </select>
              </div>

              {selectedVehicle && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setError('');
                    setLoading(true);
                    try {
                      if (unreturnedVehicleWarning) {
                        const isQualified = await checkDriverLicenseQualifies(driverId, selectedVehicle!);
                        if (!isQualified) {
                          setLicenseWarning(true);
                          setStep('confirm-license-warning');
                          return;
                        }
                        setLicenseWarning(false);

                        const hasPrdp = checkDriverPrdpQualifies(selectedVehicle!);
                        if (!hasPrdp) {
                          setPrdpWarning(true);
                          setStep('confirm-prdp-warning');
                          return;
                        }
                        setPrdpWarning(false);
                      }
                      await loadExpectedOdometer(selectedVehicle!.id);
                      goToOdometer();
                    } catch (err: any) {
                      console.error('Continue to odometer failed:', err);
                      setError(err?.message || 'Could not continue to the odometer step. Please check your connection and try again.');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    } finally {
                      setLoading(false);
                    }
                  }}
                  className="w-full bg-green-600 text-white py-4 rounded-lg font-semibold hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
                >
                  {loading ? 'Loading...' : 'Continue to Odometer Reading'}
                </button>
              )}

              {/* Show scan button as prominent CTA only when no vehicle has been selected yet,
                  or when license scan is required. After manual selection it becomes a secondary option. */}
              {!selectedVehicle ? (
                <>
                  <div className="relative my-6">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-gray-300"></div>
                    </div>
                    <div className="relative flex justify-center text-sm">
                      <span className="px-2 bg-white text-gray-500">or</span>
                    </div>
                  </div>

                  <button
                    onClick={handleScanStart}
                    className="w-full bg-blue-600 text-white py-4 rounded-lg flex items-center justify-center gap-3 hover:bg-blue-700 transition-colors"
                  >
                    <Camera className="w-6 h-6" />
                    Scan License Disk Barcode
                  </button>
                </>
              ) : (
                <button
                  onClick={handleScanStart}
                  className="w-full border border-blue-300 text-blue-600 py-2 rounded-lg flex items-center justify-center gap-2 hover:bg-blue-50 transition-colors text-sm mt-2"
                >
                  <Camera className="w-4 h-4" />
                  Scan License Disk Barcode (optional)
                </button>
              )}
            </div>
          </div>
        )}



        {step === 'enter-odometer' && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Enter Odometer Reading</h2>

            <div className="bg-green-50 rounded-lg p-4 mb-6">
              <p className="text-sm text-green-900 font-medium">Vehicle:</p>
              <p className="text-lg font-bold text-green-900">{selectedVehicle?.registration_number}</p>
              <p className="text-sm text-green-700">{selectedVehicle?.make} {selectedVehicle?.model}</p>
              <p className="text-xs text-green-600 mt-2">
                License Expires: {selectedVehicle && new Date(selectedVehicle.license_disk_expiry).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
              </p>
            </div>

            {selectedTrailer && (
              <div className="bg-teal-50 rounded-lg p-3 mb-4 flex items-center gap-3">
                <Package className="w-5 h-5 text-teal-600 flex-shrink-0" />
                <div>
                  <p className="text-sm text-teal-900 font-medium">Towing Trailer:</p>
                  <p className="text-sm font-bold text-teal-900">{selectedTrailer.registration_number} ({selectedTrailer.gvm_weight} kg)</p>
                </div>
              </div>
            )}

            {expectedOdometer !== null && (
              <div className="bg-blue-50 rounded-lg p-4 mb-4 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-blue-900">Expected Odometer Reading</p>
                  <p className="text-2xl font-bold text-blue-900">{expectedOdometer.toLocaleString()} km</p>
                  <p className="text-xs text-blue-700 mt-1">
                    {isFirstDraw ? 'Based on initial odometer reading (first draw)' : 'Based on last return transaction'}
                  </p>
                  <p className="text-xs text-blue-600 mt-2">Please verify the current odometer reading matches or is close to this value.</p>
                </div>
              </div>
            )}

            {expectedOdometer === null && (
              <div className="bg-amber-50 rounded-lg p-4 mb-4 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-amber-900">No Odometer Reference Available</p>
                  <p className="text-xs text-amber-700 mt-1">Please enter the current odometer reading carefully.</p>
                </div>
              </div>
            )}

            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Draw Date &amp; Time
                <span className="text-gray-500 font-normal ml-1">(defaults to now — change if the vehicle was drawn earlier)</span>
              </label>
              <input
                type="datetime-local"
                value={drawDateTime}
                max={nowLocal()}
                onChange={(e) => setDrawDateTime(e.target.value)}
                className="w-full border-2 border-gray-300 rounded-lg px-4 py-4 text-base bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                style={{ fontSize: '16px', minHeight: '50px' }}
              />
              <p className="text-xs text-amber-700 mt-2">
                If you change this from the current date and time, an exception report will be logged and emailed for review.
              </p>
            </div>

            <div className="mb-6">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-gray-700">Current Odometer Reading (km)</label>
                <VoiceInput value={odometerReading} onChange={setOdometerReading} numeric />
              </div>
              <input
                type="number"
                inputMode="numeric"
                pattern="[0-9]*"
                value={odometerReading}
                onChange={(e) => setOdometerReading(e.target.value)}
                className="w-full border-2 border-gray-300 rounded-lg px-4 py-4 text-lg bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                style={{ fontSize: '16px', minHeight: '50px' }}
                placeholder="125000"
                required
              />
            </div>

            <div className="mb-6">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-gray-700">
                  Trip Description <span className="text-gray-500 text-xs">(Optional)</span>
                </label>
                <VoiceInput value={tripDescription} onChange={setTripDescription} />
              </div>
              <textarea
                value={tripDescription}
                onChange={(e) => setTripDescription(e.target.value)}
                className="w-full border-2 border-gray-300 rounded-lg px-4 py-3 text-base bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
                style={{ fontSize: '16px', minHeight: '80px' }}
                placeholder="e.g., Delivery of parcels to Cape Town, then to Bellville, odometer at 21034"
                rows={3}
                maxLength={500}
              />
              <p className="text-xs text-gray-500 mt-1">
                Describe the purpose of this trip. Tap Speak to dictate, including destinations and odometer readings.
              </p>
            </div>

            <button
              onClick={handleOdometerCheck}
              disabled={loading || !odometerReading}
              className="w-full bg-green-600 text-white py-4 rounded-lg font-semibold hover:bg-green-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? 'Processing...' : 'Confirm Draw Vehicle'}
            </button>
          </div>
        )}

        {step === 'select-trailer' && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
              <Package className="w-5 h-5 text-teal-600" />
              Will you be towing a trailer?
            </h2>

            <div className="bg-green-50 rounded-lg p-3 mb-4">
              <p className="text-sm text-green-900 font-medium">Vehicle:</p>
              <p className="text-base font-bold text-green-900">{selectedVehicle?.registration_number}</p>
              <p className="text-sm text-green-700">{selectedVehicle?.make} {selectedVehicle?.model}</p>
            </div>

            <p className="text-sm text-gray-600 mb-4">
              Select a trailer from your organization's list, or choose "No trailer" to proceed without one.
            </p>

            <div className="space-y-2 mb-6">
              <button
                onClick={() => handleTrailerSelected(null)}
                disabled={loading}
                className="w-full text-left bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-lg p-4 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-gray-200 rounded-lg flex items-center justify-center flex-shrink-0">
                    <Package className="w-5 h-5 text-gray-500" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">No trailer</p>
                    <p className="text-xs text-gray-500">Proceed without towing a trailer</p>
                  </div>
                </div>
              </button>

              {availableTrailers.map((trailer) => (
                <button
                  key={trailer.id}
                  onClick={() => handleTrailerSelected(trailer)}
                  disabled={loading}
                  className="w-full text-left bg-white hover:bg-teal-50 border border-gray-200 hover:border-teal-300 rounded-lg p-4 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-teal-100 rounded-lg flex items-center justify-center flex-shrink-0">
                      <Package className="w-5 h-5 text-teal-600" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-gray-900">{trailer.registration_number}</p>
                      <p className="text-xs text-gray-500">
                        {trailer.description ? `${trailer.description} · ` : ''}{trailer.gvm_weight} kg GVM
                      </p>
                    </div>
                    <div className="text-right">
                      {trailer.gvm_weight > 750 ? (
                        <span className="text-xs bg-orange-100 text-orange-700 px-2 py-1 rounded-full">Requires Code EB+</span>
                      ) : (
                        <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded-full">Code B OK</span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            <button
              onClick={() => { setStep('scan'); setSelectedVehicle(null); }}
              className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
            >
              Select Different Vehicle
            </button>
          </div>
        )}

        {step === 'confirm-trailer-license-warning' && pendingTrailer && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-amber-900 mb-4 flex items-center gap-2">
              <Package className="w-5 h-5 text-amber-600" />
              Trailer License Warning
            </h2>

            <div className="bg-amber-50 rounded-lg p-4 mb-6">
              <AlertCircle className="w-12 h-12 text-amber-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-amber-900 text-center mb-4">
                Your license does not authorize you to tow this trailer.
              </p>

              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-amber-700">Your License:</span>
                  <span className="text-lg font-bold text-amber-900">{driverLicenseCode}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-amber-700">Trailer:</span>
                  <span className="text-lg font-bold text-amber-900">{pendingTrailer.registration_number}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-amber-700">Trailer GVM:</span>
                  <span className="text-lg font-bold text-amber-900">{pendingTrailer.gvm_weight} kg</span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-amber-200">
                  <span className="text-sm text-amber-700">Required License:</span>
                  <span className="text-lg font-bold text-amber-900">
                    {pendingTrailer.gvm_weight > 750 ? 'Code EB or higher' : 'Code B or higher'}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
              <p className="text-sm font-medium text-red-900 mb-2">Warning:</p>
              <ul className="text-xs text-red-800 space-y-1 list-disc list-inside">
                <li>Towing a trailer without the proper license is illegal</li>
                <li>You may be personally liable for any accidents or damage</li>
                <li>Your organization's insurance may not cover incidents</li>
                <li>This exception will be logged and reported to management</li>
              </ul>
            </div>

            <p className="text-sm text-gray-700 mb-6">
              If you choose to proceed, an exception report will be logged for investigation by your organization.
              It is strongly recommended that you select a different trailer or contact your supervisor.
            </p>

            <div className="space-y-3">
              <button
                onClick={() => {
                  setSelectedTrailer(pendingTrailer);
                  setTrailerWarning(true);
                  setStep('enter-odometer');
                }}
                className="w-full bg-amber-600 text-white py-4 rounded-lg font-semibold hover:bg-amber-700 transition-colors"
              >
                I Understand, Continue Anyway
              </button>

              <button
                onClick={() => {
                  setPendingTrailer(null);
                  setTrailerWarning(false);
                  setStep('select-trailer');
                }}
                className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
              >
                Select Different Trailer
              </button>
            </div>
          </div>
        )}

        {step === 'confirm-mismatch' && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-red-900 mb-4">Odometer Reading Mismatch</h2>

            <div className="bg-red-50 rounded-lg p-4 mb-6">
              <AlertCircle className="w-12 h-12 text-red-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-red-900 text-center mb-4">
                The odometer reading you entered does not match the expected reading.
              </p>

              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-red-700">Expected Reading:</span>
                  <span className="text-lg font-bold text-red-900">{expectedOdometer?.toLocaleString()} km</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-red-700">Your Reading:</span>
                  <span className="text-lg font-bold text-red-900">{parseInt(odometerReading).toLocaleString()} km</span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-red-200">
                  <span className="text-sm font-medium text-red-700">Difference:</span>
                  <span className="text-lg font-bold text-red-900">
                    {Math.abs(parseInt(odometerReading) - (expectedOdometer || 0)).toLocaleString()} km
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6">
              <p className="text-sm font-medium text-amber-900 mb-2">Possible Causes:</p>
              <ul className="text-xs text-amber-800 space-y-1 list-disc list-inside">
                <li>Vehicle was used without proper authorization</li>
                <li>Previous return was not properly recorded</li>
                <li>Odometer reading was incorrectly entered</li>
                <li>You may have selected the wrong vehicle</li>
              </ul>
            </div>

            <p className="text-sm text-gray-700 mb-6">
              If you are certain this is the correct vehicle and the odometer reading is accurate,
              an exception report will be logged for investigation by your organization.
            </p>

            <div className="space-y-3">
              <button
                onClick={() => handleSubmit(true, licenseWarning, prdpWarning, unreturnedVehicleWarning, trailerWarning, serviceOverdueWarning)}
                disabled={loading}
                className="w-full bg-red-600 text-white py-4 rounded-lg font-semibold hover:bg-red-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? 'Processing...' : 'Confirm & Log Exception'}
              </button>

              <button
                onClick={() => {
                  setStep('enter-odometer');
                  setOdometerMismatch(false);
                  setOdometerReading('');
                }}
                className="w-full bg-gray-200 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-300 transition-colors"
              >
                Re-enter Odometer Reading
              </button>

              <button
                onClick={() => {
                  setStep('scan');
                  setSelectedVehicle(null);
                  setOdometerReading('');
                  setExpectedOdometer(null);
                  setIsFirstDraw(false);
                  setOdometerMismatch(false);
                }}
                className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
              >
                Select Different Vehicle
              </button>
            </div>
          </div>
        )}

        {step === 'confirm-license-warning' && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-amber-900 mb-4">License Warning</h2>

            <div className="bg-amber-50 rounded-lg p-4 mb-6">
              <AlertCircle className="w-12 h-12 text-amber-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-amber-900 text-center mb-4">
                Your license does not authorize you to drive this vehicle.
              </p>

              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-amber-700">Your License:</span>
                  <span className="text-lg font-bold text-amber-900">{driverLicenseCode}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-amber-700">Required License:</span>
                  <span className="text-lg font-bold text-amber-900">{selectedVehicle?.license_code_required || 'Code B'}</span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-amber-200">
                <p className="text-sm text-amber-900 font-medium">Vehicle Details:</p>
                <p className="text-base font-bold text-amber-900">{selectedVehicle?.registration_number}</p>
                <p className="text-sm text-amber-700">{selectedVehicle?.make} {selectedVehicle?.model}</p>
              </div>
            </div>

            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
              <p className="text-sm font-medium text-red-900 mb-2">Warning:</p>
              <ul className="text-xs text-red-800 space-y-1 list-disc list-inside">
                <li>Driving a vehicle without the proper license is illegal</li>
                <li>You may be personally liable for any accidents or damage</li>
                <li>Your organization's insurance may not cover incidents</li>
                <li>This exception will be logged and reported to management</li>
              </ul>
            </div>

            <p className="text-sm text-gray-700 mb-6">
              If you choose to proceed, an exception report will be logged for investigation by your organization.
              It is strongly recommended that you select a different vehicle or contact your supervisor.
            </p>

            <div className="space-y-3">
              <button
                onClick={async () => {
                  const hasPrdp = checkDriverPrdpQualifies(selectedVehicle!);
                  if (!hasPrdp) {
                    setPrdpWarning(true);
                    setStep('confirm-prdp-warning');
                    return;
                  }
                  setPrdpWarning(false);
                  await loadExpectedOdometer(selectedVehicle!.id);
                  goToOdometer();
                }}
                className="w-full bg-amber-600 text-white py-4 rounded-lg font-semibold hover:bg-amber-700 transition-colors"
              >
                I Understand, Continue Anyway
              </button>

              <button
                onClick={() => {
                  setStep('scan');
                  setSelectedVehicle(null);
                  setOdometerReading('');
                  setExpectedOdometer(null);
                  setIsFirstDraw(false);
                  setLicenseWarning(false);
                }}
                className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
              >
                Select Different Vehicle
              </button>
            </div>
          </div>
        )}

        {step === 'confirm-prdp-warning' && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-red-900 mb-4">PrDP Warning</h2>

            <div className="bg-red-50 rounded-lg p-4 mb-6">
              <AlertCircle className="w-12 h-12 text-red-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-red-900 text-center mb-4">
                You do not have the required Professional Driving Permit (PrDP) to drive this vehicle.
              </p>

              <div className="space-y-3">
                <div className="flex justify-between items-start">
                  <span className="text-sm text-red-700">Your PrDP:</span>
                  <span className="text-base font-bold text-red-900 text-right">
                    {driverPrdpCategories.length > 0 ? driverPrdpCategories.join(', ') : 'None'}
                  </span>
                </div>
                <div className="flex justify-between items-start">
                  <span className="text-sm text-red-700">Required PrDP:</span>
                  <span className="text-base font-bold text-red-900 text-right">
                    {selectedVehicle?.prdp_categories?.join(', ') || 'None'}
                  </span>
                </div>
                <div className="flex justify-between items-start pt-2 border-t border-red-200">
                  <span className="text-sm font-medium text-red-700">Missing:</span>
                  <span className="text-base font-bold text-red-900 text-right">
                    {missingPrdpCategories.join(', ')}
                  </span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-red-200">
                <p className="text-sm text-red-900 font-medium">Vehicle Details:</p>
                <p className="text-base font-bold text-red-900">{selectedVehicle?.registration_number}</p>
                <p className="text-sm text-red-700">{selectedVehicle?.make} {selectedVehicle?.model}</p>
              </div>
            </div>

            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
              <p className="text-sm font-medium text-red-900 mb-2">Danger:</p>
              <ul className="text-xs text-red-800 space-y-1 list-disc list-inside">
                <li>Driving without the required PrDP is illegal and may result in criminal prosecution</li>
                <li>You may face severe fines, license suspension, or imprisonment</li>
                <li>The organization may be held liable for any accidents or violations</li>
                <li>Insurance coverage may be voided</li>
                <li>This exception will be logged and reported to management immediately</li>
              </ul>
            </div>

            <p className="text-sm text-gray-700 mb-6">
              If you choose to proceed, an exception report will be logged for immediate investigation by your organization.
              It is <strong>strongly recommended</strong> that you select a different vehicle or contact your supervisor immediately.
            </p>

            <div className="space-y-3">
              <button
                onClick={() => {
                  goToOdometer();
                }}
                className="w-full bg-red-600 text-white py-4 rounded-lg font-semibold hover:bg-red-700 transition-colors"
              >
                I Accept Full Responsibility, Continue Anyway
              </button>

              <button
                onClick={() => {
                  setStep('scan');
                  setSelectedVehicle(null);
                  setOdometerReading('');
                  setExpectedOdometer(null);
                  setIsFirstDraw(false);
                  setPrdpWarning(false);
                  setMissingPrdpCategories([]);
                }}
                className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
              >
                Select Different Vehicle
              </button>
            </div>
          </div>
        )}

        {step === 'confirm-unreturned-vehicle' && previousDriverInfo && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-red-900 mb-4">Vehicle Not Returned Warning</h2>

            <div className="bg-red-50 rounded-lg p-4 mb-6">
              <AlertCircle className="w-12 h-12 text-red-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-red-900 text-center mb-4">
                This vehicle was drawn by another driver and has not been returned.
              </p>

              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-red-700">Previous Driver:</span>
                  <span className="text-lg font-bold text-red-900">{previousDriverInfo.name}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-red-700">Last Drawn:</span>
                  <span className="text-lg font-bold text-red-900">{previousDriverInfo.lastDrawDate}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-red-700">Days Unreturned:</span>
                  <span className="text-lg font-bold text-red-900">{previousDriverInfo.daysUnreturned}</span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-red-200">
                <p className="text-sm text-red-900 font-medium">Vehicle Details:</p>
                <p className="text-base font-bold text-red-900">{selectedVehicle?.registration_number}</p>
                <p className="text-sm text-red-700">{selectedVehicle?.make} {selectedVehicle?.model}</p>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6">
              <p className="text-sm font-medium text-amber-900 mb-2">Important Information:</p>
              <ul className="text-xs text-amber-800 space-y-1 list-disc list-inside">
                <li>The vehicle may have unauthorized use or damage</li>
                <li>Previous driver may still be using the vehicle</li>
                <li>The previous driver should be contacted about the unreturned vehicle</li>
                <li>This exception will be logged and reported to management</li>
              </ul>
            </div>

            <p className="text-sm text-gray-700 mb-6">
              If you choose to proceed, an exception report will be logged for immediate investigation by your organization.
              It is recommended that you verify the vehicle's current status before proceeding.
            </p>

            <div className="space-y-3">
              <button
                onClick={async () => {
                  // Check driver's license qualification
                  const isQualified = await checkDriverLicenseQualifies(driverId, selectedVehicle!);
                  if (!isQualified) {
                    setLicenseWarning(true);
                    setStep('confirm-license-warning');
                    return;
                  }

                  setLicenseWarning(false);

                  // Check driver's PrDP qualification
                  const hasPrdp = checkDriverPrdpQualifies(selectedVehicle!);
                  if (!hasPrdp) {
                    setPrdpWarning(true);
                    setStep('confirm-prdp-warning');
                    return;
                  }

                  setPrdpWarning(false);
                  goToOdometer();
                }}
                className="w-full bg-amber-600 text-white py-4 rounded-lg font-semibold hover:bg-amber-700 transition-colors"
              >
                I Understand, Continue Anyway
              </button>

              <button
                onClick={() => {
                  setStep('scan');
                  setSelectedVehicle(null);
                  setOdometerReading('');
                  setExpectedOdometer(null);
                  setIsFirstDraw(false);
                  setUnreturnedVehicleWarning(false);
                  setPreviousDriverInfo(null);
                }}
                className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
              >
                Select Different Vehicle
              </button>
            </div>
          </div>
        )}

        {step === 'confirm-service-overdue' && serviceOverdueInfo && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-semibold text-red-900 mb-4 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-red-600" />
              Service Overdue Warning
            </h2>

            <div className="bg-red-50 rounded-lg p-4 mb-6">
              <AlertCircle className="w-12 h-12 text-red-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-red-900 text-center mb-4">
                This vehicle is overdue for service and should not be driven.
              </p>

              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-red-700">Last Service KM:</span>
                  <span className="text-lg font-bold text-red-900">{serviceOverdueInfo.lastServiceKm.toLocaleString()} km</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-red-700">Next Service Due At:</span>
                  <span className="text-lg font-bold text-red-900">{serviceOverdueInfo.nextServiceKm.toLocaleString()} km</span>
                </div>
                {serviceOverdueInfo.lastServiceDate && (
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-red-700">Last Service Date:</span>
                    <span className="text-lg font-bold text-red-900">
                      {new Date(serviceOverdueInfo.lastServiceDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-4 border-t border-red-200">
                <p className="text-sm text-red-900 font-medium">Vehicle Details:</p>
                <p className="text-base font-bold text-red-900">{selectedVehicle?.registration_number}</p>
                <p className="text-sm text-red-700">{selectedVehicle?.make} {selectedVehicle?.model}</p>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6">
              <p className="text-sm font-medium text-amber-900 mb-2">Important Information:</p>
              <ul className="text-xs text-amber-800 space-y-1 list-disc list-inside">
                <li>Driving a vehicle past its service interval can cause engine damage</li>
                <li>The vehicle may not be safe to operate</li>
                <li>Insurance coverage may be affected if the vehicle is not serviced on schedule</li>
                <li>This exception will be logged and reported to management</li>
                <li>An email notification will be sent to your organization's main user and vehicle user</li>
              </ul>
            </div>

            <p className="text-sm text-gray-700 mb-6">
              It is strongly recommended that you service this vehicle before driving it.
              If you choose to proceed, an exception report will be logged and management will be notified.
            </p>

            <div className="space-y-3">
              <button
                onClick={async () => {
                  // Check driver's license qualification
                  const isQualified = await checkDriverLicenseQualifies(driverId, selectedVehicle!);
                  if (!isQualified) {
                    setLicenseWarning(true);
                    setStep('confirm-license-warning');
                    return;
                  }

                  setLicenseWarning(false);

                  const hasPrdp = checkDriverPrdpQualifies(selectedVehicle!);
                  if (!hasPrdp) {
                    setPrdpWarning(true);
                    setStep('confirm-prdp-warning');
                    return;
                  }

                  setPrdpWarning(false);
                  await loadExpectedOdometer(selectedVehicle!.id);
                  goToOdometer();
                }}
                className="w-full bg-amber-600 text-white py-4 rounded-lg font-semibold hover:bg-amber-700 transition-colors"
              >
                I Understand, Continue Anyway
              </button>

              <button
                onClick={() => {
                  setStep('scan');
                  setSelectedVehicle(null);
                  setOdometerReading('');
                  setExpectedOdometer(null);
                  setIsFirstDraw(false);
                  setServiceOverdueWarning(false);
                  setServiceOverdueInfo(null);
                }}
                className="w-full bg-white border border-gray-300 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
              >
                Select Different Vehicle
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
