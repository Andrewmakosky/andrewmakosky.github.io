// ============================================================
//  Creative Snow by Cowbay — checklist settings
//  Edit this file to change where reports go and what gets checked.
//  After editing, bump APP_VERSION in version.js so phones pick up the change.
// ============================================================
window.APP_CONFIG = {
  // Name shown at the top of the app and on the PDF report.
  companyName: "Creative Snow by Cowbay",

  // The two kinds of inspection. Opening the app asks which one this is.
  // label is the button and the name on the report; short is its name on the
  // Sent reports switch; title is shown under the logo.
  // logo (with logoAlt, its description) is the logo at the top for that type;
  // without one, the CB logo shown while picking a type stays.
  inspectionTypes: {
    snow: { label: "Snow Inspection", short: "Snow", title: "Creative Snow Vehicle Inspection Checklist", logo: "images/logo.jpg", logoAlt: "Creative Snow by Cow Bay" },
    general: { label: "General Vehicle Inspection", short: "General", title: "Vehicle Inspection Checklist", logo: "images/cb-logo.png", logoAlt: "Cow Bay" },
  },
  // Title under the logo before an inspection type is picked.
  appTitle: "Vehicle Inspection Checklist",

  // Where completed reports are emailed. Separate multiple addresses with commas.
  reportEmail: "andrew.makosky@cowbaycontracting.com, patricia.vallejo@cowbaycontracting.com, mark.dalonzo@cowbaycontracting.com, brian.dalonzo@cowbaycontracting.com, ddalonzo@cowbaycontracting.com",

  // OPTIONAL — send the PDF report automatically, with no email app needed.
  // Follow "Automatic emailing" in README.md to set up the free Google
  // Apps Script sender, then paste its Web app URL between the quotes.
  // Leave blank and drivers send the PDF from their phone's email app instead.
  emailServiceUrl: "https://script.google.com/macros/s/AKfycbz-NCVD8CnM5mY6XbDiAavBrRl8XjXd-oVU0JGYhZs3llcsn_qH_IzHRNMTxGIu_ilV8A/exec",

  // Vehicle / equipment types the driver picks from.
  // Keep "Other" last in each list: choosing it asks the driver to type the vehicle type.
  // The driver first taps a category, then picks from its list.
  // Heading over the dropdown for each category.
  vehicleTypeLabels: {
    Truck: "Type of Vehicle",
    Machine: "Type of Machine",
  },
  // Label for the box that appears when "Other" is picked.
  vehicleOtherLabels: {
    Truck: "Describe your vehicle",
    Machine: "Describe your machine",
  },
  // Label for the unit number box.
  unitLabels: {
    Truck: "Unit / vehicle #",
    Machine: "Unit / machine #",
  },
  vehicleTypes: {
    Truck: [
      "Pickup with Plow",
      "Pickup with Plow and Spreader",
      "Small Dump Truck with Plow",
      "Small Dump Truck with Plow and Spreader",
      "Large Dump Truck with Plow",
      "Large Dump Truck with Plow and Spreader",
      "Other",
    ],
    Machine: [
      "Skid Steer",
      "Small Loader",
      "Large Payloader",
      "Backhoe",
      "Sidewalk Machine / ATV",
      "Other",
    ],
  },

  // The SNOW inspection checklist. Add, remove or rename sections and items freely.
  // Each section has a number shown in its heading (e.g. "5a"); keep them
  // unique, since saved answers and photos are tied to them.
  // A section or item with onlyFor: "Truck" or "Machine" only appears for
  // that vehicle type. An item with passInput: "Label" asks for a value when
  // answered Pass (passMultiline for a bigger box, passContacts for contact
  // name + number rows, passInDetails to also show it at the top of the report).
  // An item can also be { name: "...", passInput: "Label" }: answering Pass
  // then shows a required box with that label (e.g. the GPS ID number).
  checklist: [
    {
      number: "1",
      section: "Paperwork",
      items: [
        "Registration in vehicle",
        "Insurance card in vehicle",
        "State inspection current",
      ],
    },
    {
      number: "2",
      section: "Engine & Fluids",
      items: [
        "Starts and runs with no warning lights",
        "No major leaks (engine, transmission, hydraulic, fuel)",
        "Fluids checked: oil, coolant, transmission, power steering, brake",
        "Battery secure, terminals clean",
        "Belts, hoses, and exhaust in good shape",
      ],
    },
    {
      number: "3",
      section: "Tires & Brakes",
      items: [
        "Tires have good tread, correct pressure, no damage",
        "Wheels and lug nuts secure",
        "Service and parking brakes work",
        "Brake lines look good",
      ],
    },
    {
      number: "4",
      section: "Lights & Electrical",
      items: [
        "Headlights (high and low), tail, brake, reverse, plate lights",
        "Turn signals and hazards",
        "Plow lights and amber strobes",
        "Backup alarm and horn",
        "Wipers and washer fluid",
        "Heater and defroster",
      ],
    },
    {
      number: "5a",
      section: "Truck Plow",
      onlyFor: "Truck",
      items: [
        "Mounted securely; frame and welds not cracked",
        "Cutting edge and shoes in good condition",
        "Hydraulic hoses and fittings tight, no leaks, fluid levels acceptable",
        "Raises, lowers, and angles left/right operational",
        "Controller and wiring operational",
      ],
    },
    {
      number: "5b",
      section: "Machine Push Box",
      onlyFor: "Machine",
      items: [
        "Mounted and locked on coupler",
        "Frame, side plates, and welds not cracked",
        "Cutting edge (rubber or steel) in good condition",
        "Side wear shoes/skid in good condition",
      ],
    },
    {
      number: "6",
      section: "Salt Spreader",
      items: [
        "Mounted securely; hopper solid, no missing parts or guards",
        "Spinner and conveyor/auger work",
        "Controller, wiring, and flow gate work",
        "Hydraulic hoses free of leaks",
        "Spreader lights work",
      ],
    },
    {
      number: "7",
      section: "Cab, Visibility & Safety",
      items: [
        { name: "ROPS/Cab Frame undamaged", onlyFor: "Machine" },
        "Windshield free of major cracks",
        "Mirrors secure and adjusted; rear view clear",
        "Seat belts, seat, doors, and locks work",
        "No loose items in cab",
      ],
    },
    {
      number: "8",
      section: "Safety Equipment On Board",
      items: [
        "Fire extinguisher (charged and mounted)",
        "Safety vest",
        "Ice scraper / snow brush",
      ],
    },
    {
      number: "9",
      section: "Cow Bay Requirements",
      items: [
        "2026-2027 inspection decal installed",
        {
          name: "Driver and emergency contact info submitted",
          passInput: "Driver and emergency contacts",
          passContacts: true,
        },
        {
          name: "Driver Supervisor Contact Information",
          passInput: "Supervisor contacts",
          passContacts: true,
        },
        "Driver knows sign-in/out, dispatch, and accident reporting",
        { name: "GPS signal verified", passInput: "GPS ID number", passInDetails: true },
      ],
    },
  ],

  // The GENERAL vehicle inspection checklist. Same rules as the snow one.
  // Item IDs start with "g", so the two checklists' answers never mix.
  // answers: "Yes/No" gives a section's checks Yes / No / N/A buttons instead
  // of Pass / Fail / N/A. No then needs a note and counts as a problem, like Fail.
  // An item with problem: "Yes" makes Yes its problem answer instead, for
  // questions where Yes is bad ("Check Engine Light On").
  // An item with input: is a fill-in box instead of a check. It must be
  // filled in or marked N/A. The kinds of box:
  //   "text" plain, "caps" capitals with no autocorrect (VINs, plates, serial #s),
  //   "number" number keypad, "phone" phone keypad, "date" date picker that
  //   starts at today, "notes" a bigger box for notes, "photos" just a place
  //   for extra photos (nothing to fill in).
  // A section with info: true is all fill-in boxes ("text" unless an item says
  // otherwise). It goes at the top of the report, in place of the "Vehicle &
  // operators" card. A box's role: "company", "unit", "vehicle", "driver" or
  // "mileage" is what the report lists, email subject and Excel report show.
  generalChecklist: [
    {
      number: "1",
      section: "Vehicle information",
      info: true,
      items: [
        { name: "Date", input: "date" },
        { name: "Work Order #", input: "caps" },
        "Customer Name",
        { name: "Company Name", role: "company" },
        { name: "Driver Name", role: "driver" },
        { name: "Driver Phone #", input: "phone" },
        { name: "Unit #", input: "caps", role: "unit" },
        { name: "License Plate #", input: "caps" },
        { name: "VIN #", input: "caps" },
        { name: "Year / Make / Model of Vehicle", role: "vehicle" },
        "Engine Make",
        { name: "Engine Serial #", input: "caps" },
        { name: "Transmission Serial #", input: "caps" },
        { name: "Mileage", input: "number", role: "mileage" },
        { name: "Engine Hours", input: "number" },
      ],
    },
    {
      number: "2",
      section: "Vehicle condition",
      answers: "Yes/No",
      items: [
        { name: "Exterior Condition Noted", input: "notes" },
        { name: "Interior Condition Noted", input: "notes" },
        { name: "Existing Damage Noted", input: "notes" },
        { name: "Tire Condition Noted", input: "notes" },
        "Lights Operation Checked",
        "Wipers / Washers Checked",
        "Mirrors Checked",
        "Horns Checked",
        "Backup Alarm Checked",
        { name: "Battery Condition Noted", input: "notes" },
        { name: "Battery Voltage", input: "number" },
        "Safety Equipment Present (Triangles, Extinguisher, First Aid Kit)",
        "Seat Belt Checked",
        "Fire Extinguisher Checked",
        "Safety Decal Present",
        { name: "Vehicle Condition Photos", input: "photos" },
      ],
    },
    {
      number: "3",
      section: "Fluids & levels",
      items: [
        "Engine Oil Level",
        "Coolant Level",
        "DEF Level",
        "Fuel Level",
        "Hydraulic Oil Level",
        "Power Steering Fluid",
        "Differential Oil Level",
        "Transfer Case Oil Level",
        "Brake Fluid",
        "Windshield Washer Fluid",
        "Air Dryer Purge",
        "Air Tanks Drained",
        { name: "Leaks Noted", input: "notes" },
      ],
    },
    {
      number: "4",
      section: "Safety inspection",
      answers: "Yes/No",
      items: [
        // For warning lights, Yes (the light is on) is the problem answer.
        { name: "Check Engine Light On", problem: "Yes" },
        { name: "Warning Lights On", problem: "Yes" },
        { name: "Active Fault Codes", input: "caps" },
        { name: "ABS Light On", problem: "Yes" },
        { name: "DEF Warning On", problem: "Yes" },
        { name: "Air Pressure (PSI)", input: "number" },
        "Parking Brake Operational",
        "Service Brake Operational",
        "Brake Pads in Good Condition",
        "Suspension in Good Condition",
        "Steering Operation Checked",
        "Driveline / U-Joint Checked",
        "PTO / Hydraulic Operational",
        "Seat Belts Checked",
        "Fire Extinguisher Checked",
        "Safety Decal Present",
      ],
    },
  ],

  // Shown above the sign-off on SNOW inspections and printed on their reports.
  policy: [
    "No vehicle or equipment will be dispatched unless it has passed this inspection and has a current Cow Bay decal. Any vehicle with an unsafe condition, broken required equipment, or missing GPS or ID may be pulled from service until it's fixed.",
    "A Cow Bay decal will be applied to certify that the vehicle is approved for use. The decal does not guarantee approval for the full season. If the vehicle's condition changes, the decal can be revoked.",
  ],

  // Same, for GENERAL inspections. Leave empty for none.
  generalPolicy: [],
};
