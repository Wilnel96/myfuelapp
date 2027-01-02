import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.83.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Driver-Token",
};

interface FuelTransactionRequest {
  vehicleId: string;
  garageId: string;
  liters: number;
  pricePerLiter: number;
  totalAmount: number;
  odometerReading: number;
  location?: string;
  fuelType: string;
  licenseDiskImage?: string;
  pumpImage?: string | null;
  commissionRate: number;
  commissionAmount: number;
  netAmount: number;
  previousOdometerReading?: number | null;
  oilQuantity?: number;
  oilUnitPrice?: number;
  oilTotalAmount?: number;
  oilType?: string;
  oilBrand?: string;
  isMockLocation?: boolean;
  locationAccuracy?: number;
  locationProvider?: string;
  fuelOrderId?: string | null;
  paymentMethod?: "card" | "local_account" | "personal_card";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const driverToken = req.headers.get("X-Driver-Token");
    if (!driverToken) {
      return new Response(
        JSON.stringify({ error: "Driver token required" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const { data: session, error: sessionError } = await supabase
      .from("driver_sessions")
      .select("driver_id, expires_at")
      .eq("token", driverToken)
      .maybeSingle();

    if (sessionError || !session) {
      return new Response(
        JSON.stringify({ error: "Invalid or expired session" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (new Date(session.expires_at) < new Date()) {
      return new Response(
        JSON.stringify({ error: "Session expired", code: "SESSION_EXPIRED" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const newExpiresAt = new Date();
    newExpiresAt.setHours(newExpiresAt.getHours() + 8);
    await supabase
      .from("driver_sessions")
      .update({ expires_at: newExpiresAt.toISOString() })
      .eq("token", driverToken);

    const { data: driver, error: driverError } = await supabase
      .from("drivers")
      .select("id, organization_id, status")
      .eq("id", session.driver_id)
      .maybeSingle();

    if (driverError || !driver) {
      return new Response(
        JSON.stringify({ error: "Driver not found" }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (driver.status !== "active") {
      return new Response(
        JSON.stringify({ error: "Driver account is not active" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const transactionData: FuelTransactionRequest = await req.json();

    // ===================================================================
    // STEP 1: ACQUIRE ADVISORY LOCK TO PREVENT CONCURRENT TRANSACTIONS
    // ===================================================================
    const { data: lockAcquired } = await supabase
      .rpc("acquire_transaction_lock", {
        p_driver_id: driver.id,
        p_vehicle_id: transactionData.vehicleId,
      });

    if (!lockAcquired) {
      return new Response(
        JSON.stringify({
          error: "Another transaction is being processed for this vehicle. Please wait and try again."
        }),
        {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // ===================================================================
    // STEP 2: VALIDATE VEHICLE
    // ===================================================================
    const { data: vehicle, error: vehicleError } = await supabase
      .from("vehicles")
      .select("organization_id, tank_capacity, registration_number")
      .eq("id", transactionData.vehicleId)
      .maybeSingle();

    if (vehicleError || !vehicle) {
      return new Response(
        JSON.stringify({ error: "Vehicle not found" }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (vehicle.organization_id !== driver.organization_id) {
      return new Response(
        JSON.stringify({ error: "Vehicle does not belong to driver's organization" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // ===================================================================
    // STEP 3: CHECK SPENDING LIMITS
    // ===================================================================
    const totalTransactionAmount = transactionData.totalAmount + (transactionData.oilTotalAmount || 0);

    // Check organization spending limits
    const { data: orgLimitCheck } = await supabase
      .rpc("check_organization_spending_limit", {
        p_organization_id: driver.organization_id,
        p_transaction_amount: totalTransactionAmount,
      })
      .single();

    if (orgLimitCheck && !orgLimitCheck.allowed) {
      return new Response(
        JSON.stringify({
          error: orgLimitCheck.reason,
          details: {
            dailyLimit: orgLimitCheck.daily_limit,
            dailySpent: orgLimitCheck.daily_spent,
            monthlyLimit: orgLimitCheck.monthly_limit,
            monthlySpent: orgLimitCheck.monthly_spent,
          }
        }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Check driver spending limits
    const { data: driverLimitCheck } = await supabase
      .rpc("check_driver_spending_limit", {
        p_driver_id: driver.id,
        p_transaction_amount: totalTransactionAmount,
      })
      .single();

    if (driverLimitCheck && !driverLimitCheck.allowed) {
      return new Response(
        JSON.stringify({
          error: driverLimitCheck.reason,
          details: {
            dailyLimit: driverLimitCheck.daily_limit,
            dailySpent: driverLimitCheck.daily_spent,
            monthlyLimit: driverLimitCheck.monthly_limit,
            monthlySpent: driverLimitCheck.monthly_spent,
          }
        }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Check garage account limits (for Local Account payment option)
    const { data: garageLimitCheck } = await supabase
      .rpc("check_garage_account_limit", {
        p_organization_id: driver.organization_id,
        p_garage_id: transactionData.garageId,
        p_transaction_amount: totalTransactionAmount,
      })
      .single();

    if (garageLimitCheck && !garageLimitCheck.allowed) {
      return new Response(
        JSON.stringify({
          error: garageLimitCheck.reason,
          details: {
            monthlyLimit: garageLimitCheck.monthly_limit,
            monthlySpent: garageLimitCheck.monthly_spent,
          }
        }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    let tankCapacityWarning = false;
    if (vehicle.tank_capacity) {
      const tankCapacity = Number(vehicle.tank_capacity);
      const maxAllowedLiters = tankCapacity + 2;

      if (transactionData.liters > maxAllowedLiters) {
        return new Response(
          JSON.stringify({
            error: `Refuel amount (${transactionData.liters}L) exceeds vehicle tank capacity (${vehicle.tank_capacity}L + 2L buffer = ${maxAllowedLiters}L)`
          }),
          {
            status: 403,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      if (transactionData.liters >= tankCapacity) {
        tankCapacityWarning = true;
      }
    }

    const { data: organization } = await supabase
      .from("organizations")
      .select("payment_option")
      .eq("id", driver.organization_id)
      .maybeSingle();

    // Resolve payment method. When the driver was offered a choice (garage account +
    // card both available), the client sends the chosen method explicitly.
    let resolvedFuelCardId: string | null = null;
    let resolvedPaymentMethod: "card" | "local_account" | "personal_card" =
      transactionData.paymentMethod === "local_account" ||
      transactionData.paymentMethod === "card" ||
      transactionData.paymentMethod === "personal_card"
        ? transactionData.paymentMethod
        : "card";

    const { data: garageForPayment } = await supabase
      .from("garages")
      .select("pending_finalization")
      .eq("id", transactionData.garageId)
      .maybeSingle();

    if (resolvedPaymentMethod === "local_account") {
      if (garageForPayment?.pending_finalization === true) {
        return new Response(
          JSON.stringify({
            error: "This garage is pending finalization and accepts card payments only. Please pay by card or contact your administrator."
          }),
          {
            status: 403,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const { data: chosenGarageAccount } = await supabase
        .from("organization_garage_accounts")
        .select("id, is_active")
        .eq("organization_id", driver.organization_id)
        .eq("garage_id", transactionData.garageId)
        .maybeSingle();

      if (!chosenGarageAccount || !chosenGarageAccount.is_active) {
        return new Response(
          JSON.stringify({
            error: "No active garage account exists for this garage. Please pay by card or contact your administrator."
          }),
          {
            status: 403,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }
    } else if (resolvedPaymentMethod === "card") {
      const { data: defaultCard } = await supabase
        .from("organization_payment_cards")
        .select("id")
        .eq("organization_id", driver.organization_id)
        .eq("is_active", true)
        .eq("is_default", true)
        .maybeSingle();

      if (defaultCard) {
        resolvedFuelCardId = defaultCard.id;
      } else {
        // Fall back to any active card
        const { data: anyCard } = await supabase
          .from("organization_payment_cards")
          .select("id")
          .eq("organization_id", driver.organization_id)
          .eq("is_active", true)
          .limit(1)
          .maybeSingle();
        if (anyCard) resolvedFuelCardId = anyCard.id;
      }
    }

    let requiresFuelOrder = false;

    if (resolvedPaymentMethod === "local_account") {
      const { data: garageAccount } = await supabase
        .from("organization_garage_accounts")
        .select("id, is_active, order_required")
        .eq("organization_id", driver.organization_id)
        .eq("garage_id", transactionData.garageId)
        .maybeSingle();

      if (!garageAccount) {
        return new Response(
          JSON.stringify({
            error: "Your organization does not have an account with this garage. Please contact your administrator to set up garage accounts."
          }),
          {
            status: 403,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      requiresFuelOrder = garageAccount.order_required === true;

      if (!garageAccount.is_active) {
        return new Response(
          JSON.stringify({
            error: "Your organization's account with this garage is currently inactive. Please contact your administrator."
          }),
          {
            status: 403,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }
    }

    const { data: hasDrawn, error: drawCheckError } = await supabase
      .rpc("check_vehicle_drawn_by_driver", {
        p_vehicle_id: transactionData.vehicleId,
        p_driver_id: driver.id,
      });

    if (drawCheckError) {
      console.error("Draw check error:", drawCheckError);
      return new Response(
        JSON.stringify({ error: "Failed to verify vehicle draw status" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (!hasDrawn) {
      return new Response(
        JSON.stringify({ error: "You must draw this vehicle before you can refuel it" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const { data: garage } = await supabase
      .from("garages")
      .select("city, latitude, longitude, email_address")
      .eq("id", transactionData.garageId)
      .maybeSingle();

    let claimedOrder: { id: string; orderNumber: string; litersOrdered: number; exceeded: boolean; excessLiters: number; previousLitersUsed: number } | null = null;
    const orderUnavailableResponse = () =>
      new Response(
        JSON.stringify({ error: "This fuel order has already been used or cancelled" }),
        {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );

    if (transactionData.fuelOrderId) {
      const { data: order, error: orderError } = await supabase
        .from("fuel_orders")
        .select("id, organization_id, vehicle_id, garage_id, status, order_type, liters_ordered, liters_used, system_order_number, client_order_number")
        .eq("id", transactionData.fuelOrderId)
        .maybeSingle();

      if (orderError || !order) {
        return new Response(
          JSON.stringify({ error: "Fuel order not found" }),
          {
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      if (
        order.organization_id !== driver.organization_id ||
        order.vehicle_id !== transactionData.vehicleId ||
        order.garage_id !== transactionData.garageId
      ) {
        return new Response(
          JSON.stringify({ error: "This fuel order does not match the selected vehicle or garage" }),
          {
            status: 403,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      if (order.status !== "open") {
        return orderUnavailableResponse();
      }

      const litersOrdered = Number(order.liters_ordered);
      const previousLitersUsed = Number(order.liters_used);
      const newLitersUsed = previousLitersUsed + transactionData.liters;
      const exceeded = newLitersUsed > litersOrdered;
      const orderCompleted = order.order_type !== "multiple" || newLitersUsed >= litersOrdered;
      const nowIso = new Date().toISOString();

      const { data: claimed, error: claimError } = await supabase
        .from("fuel_orders")
        .update({
          status: orderCompleted ? "fulfilled" : "open",
          liters_used: newLitersUsed,
          exceeded,
          fulfilled_at: orderCompleted ? nowIso : null,
          updated_at: nowIso,
        })
        .eq("id", order.id)
        .eq("status", "open")
        .eq("liters_used", previousLitersUsed)
        .select("id")
        .maybeSingle();

      if (claimError || !claimed) {
        return orderUnavailableResponse();
      }

      claimedOrder = {
        id: order.id,
        orderNumber: order.client_order_number?.trim() || order.system_order_number,
        litersOrdered,
        exceeded,
        excessLiters: Math.max(0, newLitersUsed - litersOrdered),
        previousLitersUsed,
      };
    }

    const { data: transaction, error: insertError } = await supabase
      .from("fuel_transactions")
      .insert({
        organization_id: driver.organization_id,
        vehicle_id: transactionData.vehicleId,
        garage_id: transactionData.garageId,
        driver_id: driver.id,
        liters: transactionData.liters,
        price_per_liter: transactionData.pricePerLiter,
        total_amount: transactionData.totalAmount,
        commission_rate: transactionData.commissionRate,
        commission_amount: transactionData.commissionAmount,
        net_amount: transactionData.netAmount,
        previous_odometer_reading: transactionData.previousOdometerReading,
        odometer_reading: transactionData.odometerReading,
        location: transactionData.location || "Unknown",
        fuel_type: transactionData.fuelType,
        license_disk_image: transactionData.licenseDiskImage,
        pump_image: transactionData.pumpImage || null,
        number_plate_image: null,
        verified: true,
        authorized_at: new Date().toISOString(),
        oil_quantity: transactionData.oilQuantity || 0,
        oil_unit_price: transactionData.oilUnitPrice || 0,
        oil_total_amount: transactionData.oilTotalAmount || 0,
        oil_type: transactionData.oilType || null,
        oil_brand: transactionData.oilBrand || null,
        is_mock_location: transactionData.isMockLocation || false,
        location_accuracy: transactionData.locationAccuracy || null,
        location_provider: transactionData.locationProvider || null,
        payment_method: resolvedPaymentMethod,
        fuel_card_id: resolvedFuelCardId,
        fuel_order_id: claimedOrder?.id ?? null,
      })
      .select()
      .single();

    if (insertError) {
      if (claimedOrder) {
        await supabase
          .from("fuel_orders")
          .update({ status: "open", liters_used: claimedOrder.previousLitersUsed, exceeded: false, fulfilled_at: null, updated_at: new Date().toISOString() })
          .eq("id", claimedOrder.id);
      }
      console.error("Insert error:", insertError);
      return new Response(
        JSON.stringify({ error: insertError.message }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (tankCapacityWarning && vehicle.tank_capacity) {
      const tankCapacity = Number(vehicle.tank_capacity);
      const percentageFilled = ((transactionData.liters / tankCapacity) * 100).toFixed(1);

      await supabase
        .from("vehicle_exceptions")
        .insert({
          organization_id: driver.organization_id,
          vehicle_id: transactionData.vehicleId,
          driver_id: driver.id,
          transaction_id: transaction.id,
          exception_type: "tank_capacity_warning",
          description: `Refuel amount (${transactionData.liters}L) is at or near tank capacity (${tankCapacity}L). This represents ${percentageFilled}% of tank capacity. May indicate incorrect tank capacity data or fuel diversion.`,
          expected_value: `Maximum recommended: ${tankCapacity * 0.95}L (95% of capacity)`,
          actual_value: `${transactionData.liters}L`,
          resolved: false,
        });
    }

    const notifyFleetContacts = async (subject: string, html: string) => {
      const { data: orgRecipients } = await supabase
        .from("organization_users")
        .select("email")
        .eq("organization_id", driver.organization_id)
        .in("title", ["main_user", "vehicle_user"])
        .eq("active", true);

      const clientEmails = (orgRecipients ?? []).map((u: { email: string }) => u.email);
      const recipients = [...new Set([...clientEmails, garage?.email_address].filter((e): e is string => Boolean(e)))];
      if (recipients.length === 0) return;

      try {
        const emailResponse = await fetch(`${supabaseUrl}/functions/v1/send-email`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${supabaseServiceKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ to: recipients, subject, html }),
        });
        if (!emailResponse.ok) {
          console.error("Fleet exception email failed:", await emailResponse.text());
        }
      } catch (emailError) {
        console.error("Fleet exception email error:", emailError);
      }
    };

    if (requiresFuelOrder && !claimedOrder) {
      const description = `The garage account requires an open fuel order before filling up, but this fill-up of ${transactionData.liters}L had none. The fill-up was recorded as an exception for review.`;

      await supabase
        .from("vehicle_exceptions")
        .insert({
          organization_id: driver.organization_id,
          vehicle_id: transactionData.vehicleId,
          driver_id: driver.id,
          transaction_id: transaction.id,
          exception_type: "fuel_order_missing",
          description,
          expected_value: "Open fuel order for this vehicle at this garage",
          actual_value: `No open order, ${transactionData.liters}L purchased`,
          resolved: false,
        });

      await notifyFleetContacts(
        `Fuel Order Missing: ${vehicle.registration_number}`,
        `<div style="font-family: Arial, sans-serif; max-width: 600px;"><h2 style="color: #b45309;">Fuel Order Missing</h2><p>${description}</p><p><strong>Vehicle:</strong> ${vehicle.registration_number}</p><p style="color: #6b7280; font-size: 12px;">This is an automated message from MyFuelApp.</p></div>`,
      );
    }

    if (claimedOrder?.exceeded) {
      const excessLiters = claimedOrder.excessLiters.toFixed(2);
      const orderSummary = `Fuel order ${claimedOrder.orderNumber} (${claimedOrder.litersOrdered}L) was exceeded by ${excessLiters}L on a fill-up of ${transactionData.liters}L.`;

      await supabase
        .from("vehicle_exceptions")
        .insert({
          organization_id: driver.organization_id,
          vehicle_id: transactionData.vehicleId,
          driver_id: driver.id,
          transaction_id: transaction.id,
          exception_type: "fuel_order_exceeded",
          description: `${orderSummary} The fill-up was recorded as an exception for review.`,
          expected_value: `Maximum ${claimedOrder.litersOrdered}L on fuel order ${claimedOrder.orderNumber}`,
          actual_value: `${claimedOrder.previousLitersUsed + transactionData.liters}L used`,
          resolved: false,
        });

      await notifyFleetContacts(
        `Fuel Order Exceeded: ${vehicle.registration_number}`,
        `<div style="font-family: Arial, sans-serif; max-width: 600px;"><h2 style="color: #b45309;">Fuel Order Exceeded</h2><p>${orderSummary}</p><p>The fill-up has been recorded and needs review.</p><p><strong>Vehicle:</strong> ${vehicle.registration_number}<br/><strong>Garage order:</strong> ${claimedOrder.orderNumber}</p><p style="color: #6b7280; font-size: 12px;">This is an automated message from MyFuelApp.</p></div>`,
      );
    }

    if (transactionData.isMockLocation) {
      const accuracyInfo = transactionData.locationAccuracy
        ? ` GPS accuracy: ${transactionData.locationAccuracy.toFixed(1)}m.`
        : '';
      const providerInfo = transactionData.locationProvider
        ? ` Provider: ${transactionData.locationProvider}.`
        : '';

      await supabase
        .from("vehicle_exceptions")
        .insert({
          organization_id: driver.organization_id,
          vehicle_id: transactionData.vehicleId,
          driver_id: driver.id,
          transaction_id: transaction.id,
          exception_type: "mock_location_detected",
          description: `CRITICAL: Mock/fake GPS location detected during fuel transaction. This indicates the driver may be using GPS spoofing software.${accuracyInfo}${providerInfo} Location: ${transactionData.location || 'Unknown'}`,
          expected_value: "Real GPS location",
          actual_value: `Mock location: ${transactionData.location || 'Unknown'}`,
          resolved: false,
        });
    }

    if (transactionData.location && transactionData.location !== "Unknown" && garage?.latitude && garage?.longitude) {
      const [vehicleLat, vehicleLon] = transactionData.location.split(',').map(Number);
      const garageLat = Number(garage.latitude);
      const garageLon = Number(garage.longitude);

      const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
        const R = 6371000;
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
                  Math.cos(φ1) * Math.cos(φ2) *
                  Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
      };

      const distanceMeters = calculateDistance(vehicleLat, vehicleLon, garageLat, garageLon);

      if (distanceMeters > 500) {
        const distanceKm = (distanceMeters / 1000).toFixed(2);
        await supabase
          .from("vehicle_exceptions")
          .insert({
            organization_id: driver.organization_id,
            vehicle_id: transactionData.vehicleId,
            driver_id: driver.id,
            transaction_id: transaction.id,
            exception_type: "garage_location_mismatch",
            description: `Vehicle location is ${distanceKm} km away from the garage in ${garage.city}. Possible location spoofing.`,
            expected_value: `${garageLat},${garageLon}`,
            actual_value: transactionData.location,
            resolved: false,
          });
      }
    }

    // The database trigger (auto_generate_fuel_transaction_invoice) creates
    // the invoice automatically on insert. Re-fetch the transaction to get
    // the invoice_id set by the trigger. If the trigger didn't fire or failed,
    // fall back to calling the invoice generation function.
    let generatedInvoice: any = null;
    const { data: refreshedTx } = await supabase
      .from("fuel_transactions")
      .select("id, invoice_id")
      .eq("id", transaction.id)
      .maybeSingle();

    if (refreshedTx?.invoice_id) {
      const { data: inv } = await supabase
        .from("fuel_transaction_invoices")
        .select("*")
        .eq("id", refreshedTx.invoice_id)
        .maybeSingle();
      generatedInvoice = inv;
    } else {
      // Trigger didn't create an invoice — call the generation function as fallback
      try {
        const invoiceApiUrl = `${supabaseUrl}/functions/v1/generate-fuel-transaction-invoice`;
        const invoiceResponse = await fetch(invoiceApiUrl, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${supabaseServiceKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ fuelTransactionId: transaction.id }),
        });
        const invoiceResult = await invoiceResponse.json();
        if (invoiceResult.success) {
          generatedInvoice = invoiceResult.invoice;
        } else {
          console.error("Fallback invoice generation failed:", invoiceResult.error);
        }
      } catch (invoiceError) {
        console.error("Error in fallback invoice generation:", invoiceError);
      }
    }

    let instantEmailSent = false;
    if (generatedInvoice?.id) {
      const { data: org } = await supabase
        .from("organizations")
        .select("fuel_invoice_email_frequency")
        .eq("id", driver.organization_id)
        .maybeSingle();
      const { data: currentInvoice } = await supabase
        .from("fuel_transaction_invoices")
        .select("email_sent_at")
        .eq("id", generatedInvoice.id)
        .maybeSingle();

      if (org?.fuel_invoice_email_frequency === "instant" && currentInvoice && !currentInvoice.email_sent_at) {
        try {
          const sendResponse = await fetch(`${supabaseUrl}/functions/v1/send-fuel-invoice-email`, {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${supabaseServiceKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ invoiceId: generatedInvoice.id }),
          });
          if (sendResponse.ok) {
            const sendResult = await sendResponse.json();
            instantEmailSent = (sendResult.sent || 0) > 0;
          } else {
            console.error("Instant fuel invoice email failed:", await sendResponse.text());
          }
        } catch (emailError) {
          console.error("Error sending instant fuel invoice email:", emailError);
        }
      }
    }

    const responseData: any = {
      success: true,
      instantEmailSent,
      transaction: { ...transaction, invoice_id: refreshedTx?.invoice_id || transaction.invoice_id },
      invoice: generatedInvoice,
      message: generatedInvoice
        ? "Fuel transaction recorded and invoice generated"
        : "Fuel transaction recorded but invoice generation failed"
    };

    if (!generatedInvoice) {
      responseData.warning = "Transaction recorded but invoice generation failed";
    }

    if (tankCapacityWarning && vehicle.tank_capacity) {
      const tankCapacity = Number(vehicle.tank_capacity);
      responseData.warning = `WARNING: Refuel amount (${transactionData.liters}L) is at or near tank capacity (${tankCapacity}L). An exception has been logged for review.`;
      responseData.warningType = "tank_capacity";
    }

    if (claimedOrder?.exceeded) {
      const excessLiters = claimedOrder.excessLiters.toFixed(2);
      responseData.warning = `WARNING: This fill-up is ${excessLiters}L more than the fuel order ${claimedOrder.orderNumber} allowed (${claimedOrder.litersOrdered}L). The fill-up has been recorded as an exception and the garage and your organization have been notified by email.`;
      responseData.warningType = "order_exceeded";
    }

    return new Response(
      JSON.stringify(responseData),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});