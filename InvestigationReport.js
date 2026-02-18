import React, { useState, useMemo, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, SafeAreaView, StatusBar, TouchableOpacity, TouchableWithoutFeedback, ScrollView, TextInput, Platform, Alert, ActivityIndicator, Image, Modal, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppHeader from './components/AppHeader';
import { WebView } from 'react-native-webview';
import ImageViewer from 'react-native-image-zoom-viewer';
import ApiService from './services/ApiService';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

// Draft storage key - single key for one draft at a time
const DRAFT_STORAGE_KEY = '@investigation_report_draft';

const DISPATCH_STAT_OPTIONS = [
  { label: 'Select', value: 0 },
  { label: 'Pending', value: 1 },
  { label: 'Dispatched', value: 2 },
  { label: 'Repaired', value: 3 }
];

const MO_STATUS_OPTIONS = [
  { label: 'Select', value: 0 },
  { label: 'Pending', value: 1 },
  { label: 'Dispatched', value: 2 },
  { label: 'Repaired', value: 3 },
  { label: 'For Schedule', value: 4 },
  { label: 'For Turnover', value: 5 },
  { label: 'Is Already Repaired', value: 6 },
  { label: 'After The Meter Leak', value: 7 }
];

const STATUS_LABEL_TO_VALUE = MO_STATUS_OPTIONS.reduce((map, option) => {
  if (typeof option.label === 'string') {
    map[option.label.trim().toLowerCase()] = option.value;
  }
  return map;
}, {});

const toNumericValue = (value) => {
  if (value === null || value === undefined || value === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? undefined : parsed;
};

const normalizeStatusValue = (value) => {
  const numeric = toNumericValue(value);
  if (typeof numeric !== 'undefined') {
    return numeric;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized in STATUS_LABEL_TO_VALUE) {
      return STATUS_LABEL_TO_VALUE[normalized];
    }
  }
  return undefined;
};

const getDispatchStatFromMoData = (moData) => {
  if (!moData) return undefined;
  return toNumericValue(
    moData.originalData?.DispatchStat ??
    moData.originalData?.dispatchStat ??
    moData.DispatchStat ??
    moData.dispatchStat
  );
};

const getStatusValueFromMoData = (moData) => {
  if (!moData) return undefined;
  return normalizeStatusValue(
    moData.originalData?.Status ??
    moData.originalData?.status ??
    moData.Status ??
    moData.status
  );
};

export default function InvestigationReport({ onNavigate, onMenuPress, onBackPress, moData, transitionComplete = true, screenReady = true }) {
  const insets = useSafeAreaInsets();
  const headerPaddingTop = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0) + 12;

  const initialDispatchStat = getDispatchStatFromMoData(moData);
  const initialMoStatus = typeof initialDispatchStat !== 'undefined'
    ? initialDispatchStat
    : getStatusValueFromMoData(moData);
  
  const [adminRemarks, setAdminRemarks] = useState('The customer wants to finish transaction as soon as possible.');
  const [showMap, setShowMap] = useState(false);
  const [dropdownVisible, setDropdownVisible] = useState(false);
  const [dropdownField, setDropdownField] = useState(null);
  const [dropdownOptions, setDropdownOptions] = useState([]);
  const [activeTab, setActiveTab] = useState('Form');
  const [selectedImage, setSelectedImage] = useState(null);
  const [imageModalVisible, setImageModalVisible] = useState(false);
  
  // API Integration States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDraftSaving, setIsDraftSaving] = useState(false);
  const [reportStatus, setReportStatus] = useState('draft'); // draft, submitted, approved
  const [hasDraftLoaded, setHasDraftLoaded] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  // Track whether the user manually modified the MO Status dropdown so we don't
  // overwrite their selection when `dispatchStat` changes from the API.
  const [moStatusModified, setMoStatusModified] = useState(false);
  // Track whether the user manually changed the dispatchStat dropdown
  const [dispatchStatModified, setDispatchStatModified] = useState(false);
  
  // Footage sequence management
  const [currentFootageStep, setCurrentFootageStep] = useState(0);
  const [footageCompletion, setFootageCompletion] = useState({
    leakLocated: false,
    repairStarted: false,
    repair: false,
    repairCompleted: false
  });
  
  const footageSteps = [
    { key: 'leakLocated', title: 'Leak Located', description: '1 image max', required: true, maxImages: 1 },
    { key: 'repairStarted', title: 'Repair Started', description: '1 image max', required: true, maxImages: 1 },
    { key: 'repair', title: 'Repair', description: '2 images max', required: true, maxImages: 2 },
    { key: 'repairCompleted', title: 'Repair Completed', description: '2 images max', required: true, maxImages: 2 }
  ];

  // Load draft on component mount - robustly handle corrupt or oversized data
  useEffect(() => {
    const loadDraft = async () => {
      try {
        const draftJson = await AsyncStorage.getItem(DRAFT_STORAGE_KEY);
        if (!draftJson) {
          setHasDraftLoaded(true);
          return;
        }

        let draft = null;
        try {
          draft = JSON.parse(draftJson);
        } catch (parseError) {
          console.error('Failed to parse draft JSON, removing corrupt draft:', parseError);
          // Remove corrupt draft to avoid repeated failures
          await AsyncStorage.removeItem(DRAFT_STORAGE_KEY);
          Alert.alert('Corrupt Draft', 'Saved draft is corrupted and has been cleared. Starting with a fresh form.');
          setHasDraftLoaded(true);
          return;
        }

        // Log basic draft info (guarded)
        console.log('Draft found (safe):', {
          draftId: draft?.draftId || 'unknown',
          lastSaved: draft?.lastSaved || 'unknown',
          hasImages: !!(draft?.formData?.leakLocatedImages?.length || draft?.formData?.repairStartedImages?.length || draft?.formData?.repairImages?.length || draft?.formData?.repairCompletedImages?.length)
        });

        // Prompt user to load or discard draft
        Alert.alert(
          'Draft Found',
          draft && draft.lastSaved ? `A saved draft from ${new Date(draft.lastSaved).toLocaleString()} was found. Would you like to continue with this draft?` : 'A saved draft was found. Would you like to continue with this draft?',
          [
            {
              text: 'Start Fresh',
              style: 'destructive',
              onPress: async () => {
                try {
                  await AsyncStorage.removeItem(DRAFT_STORAGE_KEY);
                } catch (e) {
                  console.error('Error removing draft:', e);
                }
                console.log('Draft discarded by user');
                setHasDraftLoaded(true);
              }
            },
            {
              text: 'Load Draft',
              onPress: () => {
                try {
                  // Load the draft data including images if present
                  if (draft?.formData) {
                    // Clean up any "-" values from old drafts
                    const cleanedFormData = { ...draft.formData };
                    const fieldsToClean = ['remarks', 'materialsUsed', 'generalStatementRemarks', 
                      'rescheduleRemarks', 'reinvestigationRemarks', 'voidRemarks',
                      'installedMeterNumber', 'installedMeterType', 'installedMeterReading'];
                    
                    fieldsToClean.forEach(field => {
                      if (cleanedFormData[field] === '-') {
                        cleanedFormData[field] = '';
                      }
                    });
                    
                    setFormData(cleanedFormData);
                    // If the draft contains a MO status, treat it as user-modified to avoid
                    // overwriting it automatically with dispatchStat on subsequent updates.
                    if (typeof cleanedFormData.moStatus !== 'undefined' && cleanedFormData.moStatus !== null) {
                      setMoStatusModified(true);
                    }
                    if (typeof cleanedFormData.dispatchStat !== 'undefined' && cleanedFormData.dispatchStat !== null) {
                      setDispatchStatModified(true);
                    }
                    console.log('Draft loaded with images:', {
                      leakLocated: draft.formData.leakLocatedImages?.length || 0,
                      repairStarted: draft.formData.repairStartedImages?.length || 0,
                      repair: draft.formData.repairImages?.length || 0,
                      repairCompleted: draft.formData.repairCompletedImages?.length || 0
                    });
                  }
                  if (draft?.footageCompletion) {
                    setFootageCompletion(draft.footageCompletion);
                  }
                  if (draft?.currentFootageStep !== undefined) {
                    setCurrentFootageStep(draft.currentFootageStep);
                  }

                  // Mark draft loaded and initialize change tracking snapshot
                  setHasDraftLoaded(true);
                  initialFormDataRef.current = JSON.stringify(draft.formData || {});
                  setHasUnsavedChanges(false);

                  Alert.alert('Success', 'Draft loaded successfully.');
                } catch (loadErr) {
                  console.error('Error applying draft:', loadErr);
                  Alert.alert('Error Loading Draft', 'An error occurred while applying the saved draft. Starting fresh.');
                  setHasDraftLoaded(true);
                }
              }
            }
          ],
          { cancelable: false }
        );
      } catch (error) {
        console.error('Error loading draft (outer):', error);
        Alert.alert(
          'Error Loading Draft',
          `Failed to load saved draft (${error.message || 'unknown error'}). Starting with a fresh form.`,
          [{ text: 'OK' }]
        );
        setHasDraftLoaded(true);
      }
    };

    // Only load draft once on mount
    if (!hasDraftLoaded) {
      loadDraft();
    }
  }, [hasDraftLoaded]);

  const [formData, setFormData] = useState({
    // Repair Form Data
    referenceNo: moData?.id || '',
    nearestMeter: moData?.referenceMeter || '',
    leakLocatedImages: [],
    repairStartedImages: [],
    repairImages: [],
    repairCompletedImages: [],
    // Legacy single image fields (kept for backward compatibility)
    leakLocatedImage: '',
    repairStartedImage: '',
    damagePipeImage: '',
    replacementItemImage: '',
    installationItemImage: '',
    installedRepairedImage: '',
    restorationBackfillingImage: '',
    causeOfLeak: '',
    sandBedding: 'NO',
    procedureDone: '',
    leak: '',
    leakType: '',
    pipeMaterial: '',
    pipeSize: '',
    depth: '500',
    leakLocation: '',
    leakLocationOthers: '',
    servicelineDepth: '500',
    servicelinePipeMaterial: '',
    servicelinePipeSize: '',
    servicelineLeakLocation: '',
    servicelineSizeOfLeak: '13mm',
    flushSize: '500',
    flushDuration: '1',
    flushSource: '',
    remarks: '',
    materialsUsed: '',
    weatherCondition: '',
    repairGroup: 'PRIMARY',
    resultStatus: '',
    // Original Data
    ticketNumber: moData?.id || '',
    fullName: moData?.complainantName || '',
    mobileNumber: moData?.originalData?.reporterContact || '',
    customerType: 'Account Holder',
    jmsNumber: moData?.originalData?.jmsNumber || '',
    jmsDescription: moData?.moType || '',
    dateCreated: moData?.dateReported || '',
    // New fields
    // Keep 0 values intact using nullish coalescing so the dropdown can show 'Select' or 0
    dispatchStat: (typeof initialDispatchStat !== 'undefined') ? initialDispatchStat : 0,
    // Default MO status to the current DispatchStat when available (API sends DispatchStat)
    // so the UI reflects the backend's status immediately. The user can still change
    // the status manually which will set moStatusModified to true.
    moStatus: (typeof initialMoStatus !== 'undefined') ? initialMoStatus : 0,
    // FINDINGS Section Data
    waterMeterExpanded: true, // Water Meter section starts expanded
    meterLocationExpanded: false,
    meterComponentsExpanded: false,
    meterSizeExpanded: false,
    installationTypeExpanded: false,
    removedMeterNumber: 'A1231245J',
    removedMeterType: 'SEO CHANG',
    removedMeterReading: '00001',
    installedMeterNumber: '',
    installedMeterType: '',
    installedMeterReading: '',
    meterSize: '13mm (1/2in)',
    reconnectionFee: '500.00',
    meterLocation: '',
    meterComponents: '',
    installationType: '',
    tConnectionNumber: '',
    fConnectionNumber: '',
    primaryLineCluster: '1st Cluster',
    // Provision Assessment Data
    provisionAssessmentExpanded: false,
    noProvision: false,
    noNameTag: false,
    withProvision: false,
    withNameTag: false,
    forPayment: false,
    findings: false,
    cvne: false,
    ftml: false,
    icv: false,
    ip: false,
    le: false,
    lvp: false,
    ncv: false,
    nda: false,
    ngv: false,
    nip: false,
    nnt: false,
    npp: false,
    ns: false,
    nspu: false,
    pep: false,
    pnwa: false,
    pprp: false,
    pvp: false,
    svp: false,
    tac: false,
    wlcv: false,
    wlpp: false,
    wpp: false,
    othersRemarks: '',
    // Materials Required Data
    materialsRequiredExpanded: false,
    materialNotApplicable: false,
    materialBrassTee: false,
    materialCasing: false,
    materialCopperToGI: false,
    materialCorporationStop: false,
    materialGIBushing34: false,
    materialGICoupling34: false,
    materialGICoupling12: false,
    materialGICrossTee12: false,
    materialGICrossTee34: false,
    materialGIElbow12: false,
    materialGIElbow34: false,
    materialGINipple12: false,
    materialGINipple34x6: false,
    materialGINipple34x12: false,
    materialGIStreetElbow12: false,
    materialGIStreetElbow34: false,
    materialGITee12: false,
    materialGITee34: false,
    materialPEPipe: false,
    materialPTFEThreadSealTape: false,
    materialSaddleClamp: false,
    materialStraightMeterValve: false,
    // Transfer Meter Requirement Data
    transferMeterRequirementExpanded: false,
    transferMeterNotApplicable: false,
    transferMeterForTransfer: false,
    nearestMeterNumber: '',
    sameHouseEstablishment: false,
    otherHouseEstablishment: false,
    excavationPermit: false,
    excavationPermitNotRequired: false,
    excavationPermitRequired: false,
    privateRoad: false,
    dpwh: false,
    ceo: false,
    excavationType: false,
    acrossMacadamRoad: false,
    acrossConcreteRoad: false,
    acrossAsphaltRoad: false,
    alongMacadamRoad: false,
    alongConcreteRoad: false,
    alongAsphaltRoad: false,
    reasonForTransfer: false,
    lowWaterPressure: false,
    intermittentWaterSupply: false,
    pipelinesProneToDamage: false,
    resolveLeakProblems: false,
    obstructionToPropertyDevelopment: false,
    obstructionToGateDevelopment: false,
    newMainlineExtensionAvailable: false,
    changeInDistance: false,
    below10Meters: false,
    above11Meters: false,
    // General Statement Data
    generalStatementExpanded: false,
    noOccupant: false,
    customerNotKnown: false,
    customerNotAround: false,
    noContactNumber: false,
    incorrectNumber: false,
    contactUnreachable: false,
    noResponse: false,
    lateResponse: false,
    communicationText: false,
    communicationCall: false,
    communicationFaceToFace: false,
    communicationContactPerson: false,
    communicationRelationship: false,
    contactPersonName: '',
    contactPersonRelationship: '',
    generalStatementRemarks: '',
    // Recommendations Data
    recommendationType: 'reschedule',
    rescheduleDate: '2022-05-05',
    rescheduleForceMajeure: false,
    rescheduleCustomerRequest: false,
    rescheduleRemarks: '',
    reinvestigationCustomerRequest: false,
    reinvestigationNoOneAround: false,
    reinvestigationMeterNotFound: false,
    reinvestigationFloodedArea: false,
    reinvestigationRoadConstruction: false,
    reinvestigationRemarks: '',
    voidIncorrectJMS: false,
    voidIncorrectAccount: false,
    voidNewServiceConnection: false,
    voidSuggestedJMS: false,
    voidJMSCode: 'CS 41 - HIGH CONSUMPTION',
    voidRemarks: '',
    onHoldJMSCode: 'CS41 - METER - TRANSFER METER',
    onHoldWorkflow: 'FOR PAMD DISPATCH UNIT',
    closeAndCreateJMSCode: 'CS20 - REOPENING - REINSTALL',
    closeAndCreateWorkflow: 'FOR CSD REINSTALL DISPATCH UNIT',
    completeWorkflow: 'FOR PAYMENT VERIFICATION',
    // Footage Data
    waterMeterImage: null,
    houseEstablishmentImage: null,
    customerConfirmationImage: null,
    sketchMapImage: null,
    wrongMapTagging: false
  });

  // Use ref to store initial form data snapshot to avoid infinite loops
  const initialFormDataRef = useRef(null);

  // Store initial form data snapshot after draft loads
  useEffect(() => {
    if (hasDraftLoaded && !initialFormDataRef.current) {
      initialFormDataRef.current = JSON.stringify(formData);
      console.log('Initial form data saved for change tracking');
      setHasUnsavedChanges(false); // Start with no changes
    }
  }, [hasDraftLoaded, formData]);

  // Track changes by comparing current formData to initial snapshot
  useEffect(() => {
    if (!initialFormDataRef.current) {
      // If no initial snapshot yet, mark as changed (new form)
      setHasUnsavedChanges(true);
      return;
    }
    
    const currentFormDataString = JSON.stringify(formData);
    const hasChanges = currentFormDataString !== initialFormDataRef.current;
    
    if (hasChanges !== hasUnsavedChanges) {
      setHasUnsavedChanges(hasChanges);
      console.log('Form changes detected:', hasChanges);
    }
  }, [formData]);

  // DEBUG: Log incoming moData and key fields to verify API payload and sync behavior
  useEffect(() => {
    console.log('moData changed:', moData);
    console.log('formData.dispatchStat:', formData.dispatchStat, 'formData.moStatus:', formData.moStatus);
  }, [moData, formData.dispatchStat, formData.moStatus]);

  // Keep moStatus in sync with dispatchStat if the user hasn't manually changed moStatus.
  useEffect(() => {
    if (!moStatusModified) {
      // Only update when dispatchStat actually differs from moStatus (avoid infinite loop)
      if (String(formData.moStatus) !== String(formData.dispatchStat)) {
        setFormData(prev => ({ ...prev, moStatus: formData.dispatchStat }));
      }
    }
  }, [formData.dispatchStat, moStatusModified]);

  // If moData changes (for example, after fetch), and user hasn't modified moStatus,
  // initialize moStatus with the incoming dispatchStat or status value.
  useEffect(() => {
    if (!moStatusModified && moData) {
      const incomingDispatch = getDispatchStatFromMoData(moData);
      const incomingStatus = getStatusValueFromMoData(moData);
      const newStatus = typeof incomingDispatch !== 'undefined' ? incomingDispatch : incomingStatus;
      const currentStatus = normalizeStatusValue(formData.moStatus);
      if (typeof newStatus !== 'undefined' && newStatus !== currentStatus) {
        setFormData(prev => ({ ...prev, moStatus: newStatus }));
      }
    }
  }, [moData, moStatusModified]);

  // If moData contains a dispatchStat and user hasn't modified dispatchStat in form,
  // update the form dispatchStat so that subsequent syncing to moStatus is accurate.
  useEffect(() => {
    if (!dispatchStatModified && moData) {
      const incomingDispatch = getDispatchStatFromMoData(moData);
      const currentDispatch = toNumericValue(formData.dispatchStat);
      if (typeof incomingDispatch !== 'undefined' && incomingDispatch !== currentDispatch) {
        setFormData(prev => ({ ...prev, dispatchStat: incomingDispatch }));
      }
    }
  }, [moData, dispatchStatModified]);

  // Centralized dropdown options
  const dropdowns = useMemo(() => ({
    causeOfLeak: ['Select', 'Corrosion', 'Poor Workmanship', 'Force Majeure', 'Damage By 3rd Party', 'High Pressure', 'Others'],
    procedureDone: ['Select', 'Repair', 'Re-Pipe', 'Realignments', 'Improvements'],
    leak: ['Select', 'Service Line', 'Main Line Leak', 'Others'],
    pipeMaterial: ['Select', 'PE', 'PVC', 'Others'],
    pipeSize: ['Select', '13mm', '15mm', '20mm', '25mm', '32mm', '40mm', '50mm', 'Others'],
    leakLocation: ['Select', 'Service Pipe', 'Hydrant', 'Vertical', 'Corporation Stop', 'Elbow', 'Others'],
    flushSource: ['Select', 'Service Line', 'Blow Off Valve', 'Fire Hydrant'],
    weatherCondition: ['Select', 'Fair', 'Cloudy', 'Rain Shower', 'Heavy Rain'],
    resultStatus: ['Select', 'Repaired'],
    // Dispatch/Status dropdowns share helpers so they stay in sync with server values
    dispatchStat: DISPATCH_STAT_OPTIONS,
    moStatus: MO_STATUS_OPTIONS,
    leakType: ['Select', 'Longitudinal Crack', 'Circular Crack', 'Others'],
    servicelinePipeMaterial: ['Select', 'PE', 'PVC', 'Others'],
    servicelinePipeSize: ['Select', '13mm', '15mm', '20mm', '25mm', '32mm', '40mm', '50mm', 'Others'],
    servicelineLeakLocation: ['Select', 'Service Pipe', 'Hydrant', 'Vertical', 'Corporation Stop', 'Elbow', 'Others'],
  }), []);

  const openDropdown = (field) => {
    const options = dropdowns[field] || [];
    setDropdownField(field);
    setDropdownOptions(options);
    setDropdownVisible(true);
  };

  const selectDropdownOption = (option) => {
    if (!dropdownField) return;
    // Support both string options and object options {label, value}
    if (typeof option === 'object' && option !== null && 'label' in option && 'value' in option) {
        setFormData((prev) => ({
          ...prev,
          [dropdownField]: option.value
        }));
        // If user changed dispatchStat manually, mark that so future moData updates don't override it
        if (dropdownField === 'dispatchStat') {
          setDispatchStatModified(true);
        }
      // If the user changed MO Status, mark it as manually modified
      if (dropdownField === 'moStatus') {
        setMoStatusModified(true);
      }
      // If dispatch stat is changed by the user and moStatus is not manually modified,
      // keep moStatus in sync with dispatchStat for a friendlier UI.
      if (dropdownField === 'dispatchStat' && !moStatusModified) {
        setFormData(prev => ({ ...prev, moStatus: option.value }));
      }
    } else {
      setFormData((prev) => ({
        ...prev,
        [dropdownField]: option === 'Select' ? '' : option,
      }));
      if (dropdownField === 'dispatchStat') {
        setDispatchStatModified(true);
      }
      if (dropdownField === 'moStatus') {
        setMoStatusModified(true);
      }
      if (dropdownField === 'dispatchStat' && !moStatusModified) {
        setFormData(prev => ({ ...prev, moStatus: option === 'Select' ? '' : option }));
      }
    }
    setDropdownVisible(false);
  };

  const resolveDropdownValue = (field) => {
    if (!field) return '';
    if (field === 'dispatchStat') {
      const fromForm = toNumericValue(formData.dispatchStat);
      if (typeof fromForm !== 'undefined') {
        return fromForm;
      }
      const fromMo = getDispatchStatFromMoData(moData);
      return typeof fromMo !== 'undefined' ? fromMo : 0;
    }
    if (field === 'moStatus') {
      const fromForm = normalizeStatusValue(formData.moStatus);
      if (typeof fromForm !== 'undefined') {
        return fromForm;
      }
      const statusFromMo = getStatusValueFromMoData(moData);
      if (typeof statusFromMo !== 'undefined') {
        return statusFromMo;
      }
      const dispatchFromMo = getDispatchStatFromMoData(moData);
      return typeof dispatchFromMo !== 'undefined' ? dispatchFromMo : 0;
    }
    return (formData[field] !== undefined && formData[field] !== null && formData[field] !== '')
      ? formData[field]
      : (moData?.originalData?.[field] ?? moData?.[field] ?? '');
  };

  // Use passed data or fallback to mock data
  const data = moData || formData;

  // Helper function to prepare form data for API submission (matching SaveRepairDetails API)
  const prepareRepairDetailsData = () => {
    // Get current UTC timestamp in ISO 8601 format
    const currentDate = new Date().toISOString();
    const resolvedDispatchStat =
      toNumericValue(formData.dispatchStat) ??
      getDispatchStatFromMoData(moData) ??
      0;
    const resolvedStatus =
      normalizeStatusValue(formData.moStatus) ??
      getStatusValueFromMoData(moData) ??
      resolvedDispatchStat ??
      0;
    
    // Helper to ensure date is in UTC ISO format
    const ensureUTCDate = (dateValue) => {
      if (!dateValue) return currentDate;
      try {
        return new Date(dateValue).toISOString();
      } catch (e) {
        return currentDate;
      }
    };
    
    return {
      // Required API fields based on curl example
      RefNo: formData.referenceNo || moData?.id || '',
      DateReported: ensureUTCDate(formData.dateCreated || moData?.dateReported),
      IsScheduled: 0,
      Depth: parseInt(formData.depth) || 0,
      LeakSize: parseInt(formData.servicelineSizeOfLeak?.replace('mm', '')) || 0,
      CauseId: getCauseIdFromText(formData.causeOfLeak),
      DateLocated: currentDate,
      FlushSize: parseInt(formData.flushSize) || 0,
      DateRepairStarted: currentDate,
      MaterialsUsed: formData.materialsUsed || '',
      LeakLocatedGeom: getLocationGeometry(),
      EquipmentUsed: formData.materialsUsed || '',
      DateRepairFinished: currentDate,
      // Use UI-selected dispatchStat (defaults to existing MO data or 0)
      DispatchStat: resolvedDispatchStat,
        // Include MO Status mapping for server (optional - backend may accept this key)
        Status: resolvedStatus,
      ProcedureId: getProcedureIdFromText(formData.procedureDone),
      WeatherId: getWeatherIdFromText(formData.weatherCondition),
      PipeSize: parseInt(formData.pipeSize) || 0,
      PipeMaterialId: getPipeMaterialIdFromText(formData.pipeMaterial),
      RepairStartedGeom: getLocationGeometry(),
      Remarks: formData.remarks || '',
      IsRepaired: formData.resultStatus === 'REPAIRED' ? 1 : 0,
      LeakLocation: getLeakLocationIdFromText(formData.leakLocation),
      FlushDuration: parseInt(formData.flushDuration) || 0,
      PipeMaterialOthers: formData.leakLocationOthers || '',
      IsAlreadyRepaired: 0,
      IsTurnover: 0,
      RepairFinishedGeom: getLocationGeometry(),
      SandBedding: formData.sandBedding === 'YES' ? 1 : 0,
      MlLeakType: getLeakTypeIdFromText(formData.leakType),
      MaterialsRetrieved: formData.materialsUsed || ''
    };
  };

  // Helper function to get location geometry string
  const getLocationGeometry = () => {
    if (moData?.geometry) {
      const coords = moData.geometry.coordinates || [moData.geometry.longitude, moData.geometry.latitude];
      return `POINT(${coords[0]} ${coords[1]})`;
    }
    return '';
  };

  // Helper functions to map text values to IDs (you may need to adjust based on your backend)
  const getCauseIdFromText = (causeText) => {
    const causeMap = {
      'Pipe Burst': 1,
      'Joint Failure': 2,
      'Corrosion': 3,
      'External Damage': 4,
    };
    return causeMap[causeText] || 0;
  };

  const getProcedureIdFromText = (procedureText) => {
    const procedureMap = {
      'Excavation': 1,
      'Pipe Replacement': 2,
      'Joint Repair': 3,
      'Valve Repair': 4,
    };
    return procedureMap[procedureText] || 0;
  };

  const getWeatherIdFromText = (weatherText) => {
    const weatherMap = {
      'Clear': 1,
      'Rainy': 2,
      'Cloudy': 3,
    };
    return weatherMap[weatherText] || 0;
  };

  const getPipeMaterialIdFromText = (materialText) => {
    const materialMap = {
      'PVC': 1,
      'HDPE': 2,
      'GI': 3,
      'CI': 4,
    };
    return materialMap[materialText] || 0;
  };

  const getLeakLocationIdFromText = (locationText) => {
    const locationMap = {
      'Main Line': 1,
      'Service Line': 2,
      'Meter Connection': 3,
    };
    return locationMap[locationText] || 0;
  };

  const getLeakTypeIdFromText = (leakTypeText) => {
    const leakTypeMap = {
      'Crack': 1,
      'Hole': 2,
      'Joint Failure': 3,
    };
    return leakTypeMap[leakTypeText] || 0;
  };

  // Validate required fields
  const validateForm = () => {
    const errors = [];
    
    if (!formData.referenceNo) errors.push('Reference Number is required');
    if (!formData.nearestMeter) errors.push('Nearest Meter is required');
    if (!formData.causeOfLeak) errors.push('Cause of Leak is required');
    if (!formData.procedureDone) errors.push('Procedure Done is required');
    
    // Add more validation rules as needed
    
    return errors;
  };

  // Save as draft
  const handleSaveDraft = async () => {
    try {
      setIsDraftSaving(true);
      
      // Create a safe copy of moData (only serializable fields)
      const safeMoData = moData ? {
        id: moData.id,
        complainantName: moData.complainantName,
        referenceMeter: moData.referenceMeter,
        dateReported: moData.dateReported,
        moType: moData.moType,
        originalData: moData.originalData ? {
          reporterContact: moData.originalData.reporterContact,
          jmsNumber: moData.originalData.jmsNumber,
        } : null
      } : null;
      
      // Create a lightweight version of formData WITHOUT base64 images
      // Only save URIs to reduce storage size dramatically
      const lightweightFormData = {
        ...formData,
        leakLocatedImages: (formData.leakLocatedImages || []).map(img => ({ uri: img.uri })),
        repairStartedImages: (formData.repairStartedImages || []).map(img => ({ uri: img.uri })),
        repairImages: (formData.repairImages || []).map(img => ({ uri: img.uri })),
        repairCompletedImages: (formData.repairCompletedImages || []).map(img => ({ uri: img.uri })),
      };
      
      // Prepare draft data - WITHOUT base64 to save space
      const draftData = {
        formData: lightweightFormData, // Only URIs, no base64
        footageCompletion: footageCompletion,
        currentFootageStep: currentFootageStep,
        moData: safeMoData,
        lastSaved: new Date().toISOString(),
        draftId: moData?.id || `draft_${Date.now()}`
      };
      
      // Try to stringify first to catch serialization errors
      let draftJson;
      try {
        draftJson = JSON.stringify(draftData);
      } catch (stringifyError) {
        console.error('Failed to stringify draft data:', stringifyError);
        throw new Error(`Cannot convert draft to JSON: ${stringifyError.message}`);
      }
      
      // Calculate approximate size for logging
      const draftSize = draftJson.length;
      console.log(`Draft size: ${(draftSize / 1024).toFixed(2)} KB`);
      
      // Save to AsyncStorage - this will replace any existing draft
      await AsyncStorage.setItem(DRAFT_STORAGE_KEY, draftJson);
      
      console.log('Draft saved successfully:', draftData.draftId);
      console.log('Images saved in draft (URIs only):', {
        leakLocated: formData.leakLocatedImages?.length || 0,
        repairStarted: formData.repairStartedImages?.length || 0,
        repair: formData.repairImages?.length || 0,
        repairCompleted: formData.repairCompletedImages?.length || 0
      });
      
      setReportStatus('draft');
      
      // Reset change tracking after successful save
      initialFormDataRef.current = JSON.stringify(formData);
      setHasUnsavedChanges(false);
      
      Alert.alert(
        'Draft Saved',
        'Your investigation report has been saved as draft. Note: Images are saved as references only to save space.',
        [{ text: 'OK' }]
      );
    } catch (error) {
      console.error('Error saving draft (full):', error);
      console.error('Error name:', error.name);
      console.error('Error message:', error.message);
      console.error('Error stack:', error.stack);
      
      // Check for specific SQLite errors
      if (error.message && (
        error.message.includes('SQLite') || 
        error.message.includes('database') || 
        error.message.includes('disk is full') ||
        error.message.includes('SQLITE_FULL') ||
        error.message.includes('No such file or directory')
      )) {
        Alert.alert(
          'Storage Error',
          'Cannot save draft due to storage issues:\n\n' +
          '• Device storage may be full\n' +
          '• App data directory may be corrupted\n\n' +
          'Try:\n' +
          '1. Clear app cache/data\n' +
          '2. Free up device storage\n' +
          '3. Restart the app',
          [{ text: 'OK' }]
        );
      } else if (error.message && (error.message.includes('quota') || error.message.includes('QuotaExceededError'))) {
        Alert.alert(
          'Storage Full',
          'Unable to save draft - device storage is full. Try removing some images or clearing device storage.',
          [{ text: 'OK' }]
        );
      } else if (error.message && error.message.includes('JSON')) {
        Alert.alert(
          'Error',
          `Cannot save draft: ${error.message}`,
          [{ text: 'OK' }]
        );
      } else {
        Alert.alert(
          'Error',
          `An unexpected error occurred while saving draft: ${error.message || 'Unknown error'}. Please check console logs.`,
          [{ text: 'OK' }]
        );
      }
    } finally {
      setIsDraftSaving(false);
    }
  };

  // Clear draft manually (can be called from UI if needed)
  const handleClearDraft = async () => {
    Alert.alert(
      'Clear Draft',
      'Are you sure you want to clear the saved draft? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Clear', 
          style: 'destructive',
          onPress: async () => {
            try {
              await AsyncStorage.removeItem(DRAFT_STORAGE_KEY);
              Alert.alert('Success', 'Draft cleared successfully.');
            } catch (error) {
              console.error('Error clearing draft:', error);
              Alert.alert('Error', 'Failed to clear draft.');
            }
          }
        }
      ]
    );
  };

  // Submit final report
  const handleSaveReport = async () => {
    try {
      // Validate form first
      const validationErrors = validateForm();
      if (validationErrors.length > 0) {
        Alert.alert(
          'Validation Error',
          validationErrors.join('\n'),
          [{ text: 'OK' }]
        );
        return;
      }

      // Show confirmation dialog
      Alert.alert(
        'Submit Report',
        'Are you sure you want to submit this investigation report? This action cannot be undone.',
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Submit', 
            style: 'default',
            onPress: async () => {
              setIsSubmitting(true);
              
              try {
                const repairDetailsData = prepareRepairDetailsData();
                
                // Prepare images array for the API (format: [{uri, type, name}, ...])
                const images = [];
                
                // Get all images from each step
                const leakLocatedImages = formData.leakLocatedImages || [];
                const repairStartedImages = formData.repairStartedImages || [];
                const repairImages = formData.repairImages || [];
                const repairCompletedImages = formData.repairCompletedImages || [];
                
                // Add leak located images
                leakLocatedImages.forEach((image, index) => {
                  images.push({
                    uri: image.uri,
                    type: 'image/jpeg',
                    name: `leak_located_${index + 1}.jpg`
                  });
                });
                
                // Add repair started images
                repairStartedImages.forEach((image, index) => {
                  images.push({
                    uri: image.uri,
                    type: 'image/jpeg',
                    name: `repair_started_${index + 1}.jpg`
                  });
                });
                
                // Add repair images
                repairImages.forEach((image, index) => {
                  images.push({
                    uri: image.uri,
                    type: 'image/jpeg',
                    name: `repair_${index + 1}.jpg`
                  });
                });
                
                // Add repair completed images
                repairCompletedImages.forEach((image, index) => {
                  images.push({
                    uri: image.uri,
                    type: 'image/jpeg',
                    name: `repair_completed_${index + 1}.jpg`
                  });
                });
                
                console.log('Submitting with', images.length, 'images');
                console.log('Repair data:', repairDetailsData);
                
                const result = await ApiService.submitRepairDetails(repairDetailsData, images);
                
                console.log('API Result:', result);
                
                if (result && result.success) {
                  setReportStatus('submitted');
                  
                  // Clear the draft after successful submission
                  try {
                    await AsyncStorage.removeItem(DRAFT_STORAGE_KEY);
                    console.log('Draft cleared after successful submission');
                  } catch (clearError) {
                    console.error('Error clearing draft:', clearError);
                  }
                  
                  Alert.alert(
                    'Success',
                    'Investigation report submitted successfully!',
                    [
                      { 
                        text: 'OK', 
                        onPress: () => {
                          // Navigate back to previous screen
                          onBackPress();
                        }
                      }
                    ]
                  );
                } else {
                  Alert.alert(
                    'Submission Failed',
                    result?.error || 'Failed to submit report. Please try again.',
                    [{ text: 'OK' }]
                  );
                }
              } catch (error) {
                console.error('Error submitting report:', error);
                Alert.alert(
                  'Error',
                  'An unexpected error occurred while submitting the report.',
                  [{ text: 'OK' }]
                );
              } finally {
                setIsSubmitting(false);
              }
            }
          }
        ]
      );
    } catch (error) {
      console.error('Error in handleSaveReport:', error);
      Alert.alert('Error', 'An unexpected error occurred.');
    }
  };

  // Image modal handlers
  const openImageModal = (imageUri, title) => {
    setSelectedImage({ uri: imageUri, title: title });
    setImageModalVisible(true);
  };

  const closeImageModal = () => {
    setImageModalVisible(false);
    setSelectedImage(null);
  };

  // Footage navigation functions
  const goToNextStep = () => {
    if (currentFootageStep < footageSteps.length - 1) {
      const currentStep = footageSteps[currentFootageStep];
      if (footageCompletion[currentStep.key]) {
        setCurrentFootageStep(currentFootageStep + 1);
      } else {
        Alert.alert(
          'Step Required',
          `Please complete "${currentStep.title}" before proceeding to the next step.`,
          [{ text: 'OK' }]
        );
      }
    }
  };

  const goToPreviousStep = () => {
    if (currentFootageStep > 0) {
      setCurrentFootageStep(currentFootageStep - 1);
    }
  };

  // Request camera and media library permissions with graceful error handling
  const requestPermissions = async () => {
    try {
      // Check current permission status first
      const cameraPermission = await ImagePicker.getCameraPermissionsAsync();
      const mediaPermission = await MediaLibrary.getPermissionsAsync();
      
      let cameraStatus = cameraPermission.status;
      let mediaLibraryStatus = mediaPermission.status;
      
      // Request camera permission if not granted
      if (cameraStatus !== 'granted') {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        cameraStatus = status;
      }
      
      // Request media library permission if not granted
      if (mediaLibraryStatus !== 'granted') {
        const { status } = await MediaLibrary.requestPermissionsAsync();
        mediaLibraryStatus = status;
      }
      
      // Handle denied permissions gracefully
      if (cameraStatus !== 'granted') {
        Alert.alert(
          'Camera Permission Required',
          'Please enable camera access in your device settings to take photos for investigation reports.',
          [
            { text: 'Cancel', style: 'cancel' },
            { 
              text: 'Try Again', 
              onPress: () => requestPermissions() // Re-ask for permission
            }
          ]
        );
        return false;
      }
      
      if (mediaLibraryStatus !== 'granted') {
        Alert.alert(
          'Media Library Permission Required',
          'Please enable media library access in your device settings to save photos for investigation reports.',
          [
            { text: 'Cancel', style: 'cancel' },
            { 
              text: 'Try Again', 
              onPress: () => requestPermissions() // Re-ask for permission
            }
          ]
        );
        return false;
      }
      
      return true;
    } catch (error) {
      // Silently handle permission errors without console errors
      console.log('Permission request was cancelled or rejected by user');
      Alert.alert(
        'Permission Required',
        'Camera and media library access are needed to take photos. Would you like to try again?',
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Try Again', 
            onPress: () => requestPermissions() // Re-ask for permission
          }
        ]
      );
      return false;
    }
  };

  // Take photo with camera
  const takePhoto = async (stepKey) => {
    try {
      const hasPermission = await requestPermissions();
      if (!hasPermission) return;

      // Get current step configuration
      const currentStep = footageSteps.find(step => step.key === stepKey);
      const currentImages = formData[`${stepKey}Images`] || [];
      
      // Check if max images reached
      if (currentImages.length >= currentStep.maxImages) {
        Alert.alert(
          'Maximum Images Reached',
          `You can only add ${currentStep.maxImages} image(s) for ${currentStep.title}.`,
          [{ text: 'OK' }]
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        aspect: [4, 3],
        quality: 0.8,
        base64: true
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const imageUri = result.assets[0].uri;
        const base64 = result.assets[0].base64;
        
        // Add new image to the array
        const newImage = {
          uri: imageUri,
          base64: `data:image/jpeg;base64,${base64}`
        };
        
        setFormData(prev => ({
          ...prev,
          [`${stepKey}Images`]: [...currentImages, newImage]
        }));
        
        // Mark step as completed if we have at least one image
        setFootageCompletion(prev => ({
          ...prev,
          [stepKey]: true
        }));
        
        Alert.alert('Success', `Photo ${currentImages.length + 1} of ${currentStep.maxImages} captured successfully!`);
      }
    } catch (error) {
      // Handle camera errors gracefully without console errors
      if (error.message && error.message.includes('permission')) {
        // Permission-related error - re-ask for permission
        console.log('Camera permission error, re-requesting permissions');
        Alert.alert(
          'Permission Required',
          'Camera access is needed. Would you like to grant permission?',
          [
            { text: 'Cancel', style: 'cancel' },
            { 
              text: 'Grant Permission', 
              onPress: () => takePhoto(stepKey) // Retry after permission
            }
          ]
        );
      } else if (error.message && error.message.includes('cancelled')) {
        // User cancelled - no error needed
        console.log('User cancelled photo capture');
      } else {
        // Other errors - show generic message
        console.log('Camera error:', error.message || 'Unknown error');
        Alert.alert(
          'Camera Error',
          'Unable to access camera. Please try again.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Retry', onPress: () => takePhoto(stepKey) }
          ]
        );
      }
    }
  };

  const handleCameraPress = (stepKey) => {
    // Directly launch camera without showing gallery option
    takePhoto(stepKey);
  };

  const handleDeletePress = (stepKey, imageIndex = null) => {
    Alert.alert(
      'Delete Photo',
      imageIndex !== null 
        ? `Are you sure you want to delete photo ${imageIndex + 1}?`
        : 'Are you sure you want to delete all photos for this step?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive',
          onPress: () => {
            if (imageIndex !== null) {
              // Delete specific image from array
              const currentImages = formData[`${stepKey}Images`] || [];
              const updatedImages = currentImages.filter((_, index) => index !== imageIndex);
              
              setFormData(prev => ({
                ...prev,
                [`${stepKey}Images`]: updatedImages
              }));
              
              // Mark step as incomplete if no images left
              if (updatedImages.length === 0) {
                setFootageCompletion(prev => ({
                  ...prev,
                  [stepKey]: false
                }));
              }
            } else {
              // Delete all images
              setFormData(prev => ({
                ...prev,
                [`${stepKey}Images`]: []
              }));
              
              setFootageCompletion(prev => ({
                ...prev,
                [stepKey]: false
              }));
            }
          }
        }
      ]
    );
  };

  // Get coordinates from MO data or use default
  const getMapCoordinates = () => {
    console.log('MO Data for coordinates:', moData);
    
    if (moData && moData.geometry) {
      console.log('Geometry data:', moData.geometry);
      
      // Handle different coordinate formats
      let latitude, longitude;
      
      if (moData.geometry.coordinates && Array.isArray(moData.geometry.coordinates)) {
        // GeoJSON format: [longitude, latitude]
        if (moData.geometry.coordinates.length >= 2) {
          [longitude, latitude] = moData.geometry.coordinates;
        }
      } else if (moData.geometry.latitude && moData.geometry.longitude) {
        // Direct lat/lng format
        latitude = moData.geometry.latitude;
        longitude = moData.geometry.longitude;
      } else if (moData.originalData && moData.originalData.geometry) {
        // Check original data for coordinates
        const origGeometry = moData.originalData.geometry;
        if (origGeometry.coordinates && Array.isArray(origGeometry.coordinates)) {
          [longitude, latitude] = origGeometry.coordinates;
        } else if (origGeometry.latitude && origGeometry.longitude) {
          latitude = origGeometry.latitude;
          longitude = origGeometry.longitude;
        }
      }
      
      if (latitude && longitude) {
        console.log('Using coordinates:', { latitude, longitude });
        return {
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        };
      }
    }
    
    console.log('Using default coordinates');
    // Default coordinates (Davao City)
    return {
      latitude: 7.0731,
      longitude: 125.6128,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };
  };

  const getMarkerCoordinates = () => {
    if (moData && moData.geometry) {
      // Handle different coordinate formats
      let latitude, longitude;
      
      if (moData.geometry.coordinates && Array.isArray(moData.geometry.coordinates)) {
        // GeoJSON format: [longitude, latitude]
        if (moData.geometry.coordinates.length >= 2) {
          [longitude, latitude] = moData.geometry.coordinates;
        }
      } else if (moData.geometry.latitude && moData.geometry.longitude) {
        // Direct lat/lng format
        latitude = moData.geometry.latitude;
        longitude = moData.geometry.longitude;
      } else if (moData.originalData && moData.originalData.geometry) {
        // Check original data for coordinates
        const origGeometry = moData.originalData.geometry;
        if (origGeometry.coordinates && Array.isArray(origGeometry.coordinates)) {
          [longitude, latitude] = origGeometry.coordinates;
        } else if (origGeometry.latitude && origGeometry.longitude) {
          latitude = origGeometry.latitude;
          longitude = origGeometry.longitude;
        }
      }
      
      if (latitude && longitude) {
        return {
          latitude: parseFloat(latitude),
          longitude: parseFloat(longitude),
        };
      }
    }
    
    // Default coordinates
    return {
      latitude: 7.0731,
      longitude: 125.6128,
    };
  };

  // Generate Leaflet map HTML for investigation
  const generateInvestigationMapHTML = () => {
    const mapRegion = getMapCoordinates();
    const markerCoords = getMarkerCoordinates();
    
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
          <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
          <style>
            body { margin: 0; padding: 0; }
            #map { width: 100%; height: 100vh; }
          </style>
        </head>
        <body>
          <div id="map"></div>
          <script>
            var map = L.map('map').setView([${mapRegion.latitude}, ${mapRegion.longitude}], 16);
            
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
              attribution: '© OpenStreetMap contributors',
              maxZoom: 19
            }).addTo(map);

            // Add marker for investigation site
            var marker = L.marker([${markerCoords.latitude}, ${markerCoords.longitude}])
              .addTo(map)
              .bindPopup('${moData ? `Leak Location - ${moData.id}` : "Investigation Site"}')
              .openPopup();
          </script>
        </body>
      </html>
    `;
  };

  // Memoize the map component to prevent unnecessary re-renders
  const memoizedMapView = useMemo(() => {
    return (
      <WebView
        style={styles.realMap}
        source={{ html: generateInvestigationMapHTML() }}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        startInLoadingState={true}
        scalesPageToFit={true}
      />
    );
  }, [moData]);


  const renderFormTab = () => (
    <View style={styles.formContent}>
      {/* NEW: Status Card placed on top of report details */}
      <View style={styles.panel}>
        <View style={styles.remarksLabelContainer}>
          <Text style={styles.remarksLabel}>Status</Text>
        </View>
        <View style={styles.panelContent}>
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Status</Text>
            <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('moStatus')}>
            <Text style={styles.dropdownButtonText}>{(() => {
                // Prefer any explicit moStatus set by the form, else prefer form's dispatchStat
                // if set (this reflects the server or user) and finally fall back to moData fields.
                const formMoStatusExists = (typeof formData.moStatus !== 'undefined' && formData.moStatus !== null && formData.moStatus !== '');
                const formDispatchExists = (typeof formData.dispatchStat !== 'undefined' && formData.dispatchStat !== null && formData.dispatchStat !== '');
                const fallbackDispatch = getDispatchStatFromMoData(moData);
                const fallbackStatus = getStatusValueFromMoData(moData);
                const fallbackValue = typeof fallbackDispatch !== 'undefined' ? fallbackDispatch : fallbackStatus;
                const rawVal = formMoStatusExists ? formData.moStatus : (formDispatchExists ? formData.dispatchStat : fallbackValue);
                const normalizedVal = normalizeStatusValue(
                  typeof rawVal !== 'undefined' ? rawVal : fallbackStatus
                );
                const resolvedValue = (typeof normalizedVal !== 'undefined') ? normalizedVal : 0;
                const opt = dropdowns.moStatus.find(o => o.value === resolvedValue);
                return opt ? opt.label : 'Select';
              })()}</Text>
              <Ionicons name="chevron-down" size={16} color="#6b7280" />
            </TouchableOpacity>
          </View>
        </View>
      </View>
      {/* REPORT DETAILS Panel */}
      <View style={styles.panel}>
        <View style={styles.remarksLabelContainer}>
          <Text style={styles.remarksLabel}>Report Details</Text>
        </View>
        <View style={styles.panelContent}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Reference Number</Text>
            <Text style={styles.infoColon}>:</Text>
            <Text style={styles.infoDisplayText}>{data.id || 'N/A'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Full Name</Text>
            <Text style={styles.infoColon}>:</Text>
            <Text style={styles.infoDisplayText}>{data.complainantName || 'N/A'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Mobile Number</Text>
            <Text style={styles.infoColon}>:</Text>
            <Text style={styles.infoDisplayText}>{data.originalData?.reporterContact || 'N/A'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Location</Text>
            <Text style={styles.infoColon}>:</Text>
            <Text style={styles.infoDisplayText}>{data.location || 'N/A'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Reference Meter No.</Text>
            <Text style={styles.infoColon}>:</Text>
            <Text style={styles.infoDisplayText}>{data.referenceMeter || 'N/A'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>MO Details</Text>
            <Text style={styles.infoColon}>:</Text>
            <Text style={styles.infoDisplayText}>{data.moType || 'Leak Report'}</Text>
          </View>
        </View>
      </View>

      {/* FOOTAGES Panel */}
      <View style={styles.panel}>
        <View style={styles.remarksLabelContainer}>
          <Text style={styles.remarksLabel}>Footages</Text>
        </View>
        <View style={styles.panelContent}>
          
          {/* Progress Indicator */}
          <View style={styles.progressContainer}>
            <Text style={styles.progressText}>
              Step {currentFootageStep + 1} of {footageSteps.length}: {footageSteps[currentFootageStep].title}
            </Text>
            <View style={styles.progressBar}>
              <View style={[styles.progressFill, { width: `${((currentFootageStep + 1) / footageSteps.length) * 100}%` }]} />
            </View>
          </View>

          {/* Current Step Display */}
          <View style={styles.currentStepContainer}>
            <View style={styles.currentStepHeader}>
              <Text style={styles.currentStepTitle}>
                {currentFootageStep + 1}. {footageSteps[currentFootageStep].title}
              </Text>
              <Text style={styles.currentStepDescription}>
                ({footageSteps[currentFootageStep].description}) <Text style={styles.requiredAsterisk}>*</Text>
              </Text>
              {footageCompletion[footageSteps[currentFootageStep].key] && (
                <Ionicons name="checkmark-circle" size={20} color="#10b981" style={styles.completedIcon} />
              )}
            </View>
            
            <View style={styles.footageStatus}>
              {(() => {
                const currentImages = formData[`${footageSteps[currentFootageStep].key}Images`] || [];
                const currentStep = footageSteps[currentFootageStep];
                
                if (currentImages.length > 0) {
                  return (
                    <View style={styles.multiImageContainer}>
                      {currentImages.map((image, index) => (
                        <View key={index} style={styles.imageItemContainer}>
                          <TouchableOpacity 
                            style={styles.imagePreviewContainer}
                            onPress={() => openImageModal(image.uri, `${currentStep.title} - Photo ${index + 1}`)}
                          >
                            <Image 
                              source={{ uri: image.uri }}
                              style={styles.imagePreviewSmall}
                              resizeMode="cover"
                            />
                            <Text style={styles.imageIndexText}>{index + 1}/{currentStep.maxImages}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity 
                            style={styles.deleteImageButton}
                            onPress={() => handleDeletePress(currentStep.key, index)}
                          >
                            <Ionicons name="close-circle" size={24} color="#ef4444" />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  );
                }
                
                return <Text style={styles.footageStatusText}>No Images Selected</Text>;
              })()}
            </View>
            
            <View style={styles.footageActions}>
              {(() => {
                const currentImages = formData[`${footageSteps[currentFootageStep].key}Images`] || [];
                const currentStep = footageSteps[currentFootageStep];
                const canAddMore = currentImages.length < currentStep.maxImages;
                
                return (
                  <>
                    <TouchableOpacity 
                      style={[
                        styles.cameraButton,
                        !canAddMore && styles.disabledButton
                      ]}
                      onPress={() => handleCameraPress(currentStep.key)}
                      disabled={!canAddMore}
                    >
                      <Ionicons name="camera" size={20} color="#ffffff" />
                      <Text style={styles.cameraButtonText}>
                        {currentImages.length}/{currentStep.maxImages}
                      </Text>
                    </TouchableOpacity>
                  </>
                );
              })()}
            </View>
          </View>

          {/* Navigation Buttons */}
          <View style={styles.navigationContainer}>
            <TouchableOpacity 
              style={[styles.navButton, currentFootageStep === 0 && styles.disabledButton]}
              onPress={goToPreviousStep}
              disabled={currentFootageStep === 0}
            >
              <Ionicons name="chevron-back" size={20} color={currentFootageStep === 0 ? "#9ca3af" : "#374151"} />
              <Text style={[styles.navButtonText, currentFootageStep === 0 && styles.disabledText]}>
                Previous
              </Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={[styles.navButton, currentFootageStep === footageSteps.length - 1 && styles.disabledButton]}
              onPress={goToNextStep}
              disabled={currentFootageStep === footageSteps.length - 1}
            >
              <Text style={[styles.navButtonText, currentFootageStep === footageSteps.length - 1 && styles.disabledText]}>
                Next
              </Text>
              <Ionicons name="chevron-forward" size={20} color={currentFootageStep === footageSteps.length - 1 ? "#9ca3af" : "#374151"} />
            </TouchableOpacity>
          </View>

        </View>
      </View>


      {/* FINDINGS Panel */}
      <View style={styles.panel}>
        <View style={styles.remarksLabelContainer}>
          <Text style={styles.remarksLabel}>Findings</Text>
        </View>
        <View style={styles.panelContent}>
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Cause of Leak</Text>
            <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('causeOfLeak')}>
              <Text style={styles.dropdownButtonText}>{formData.causeOfLeak || "Select"}</Text>
              <Ionicons name="chevron-down" size={16} color="#6b7280" />
            </TouchableOpacity>
          </View>
          
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Sand Bedding</Text>
            <View style={styles.radioButtonContainer}>
              <TouchableOpacity 
                style={styles.radioButtonRow}
                onPress={() => setFormData({...formData, sandBedding: 'YES'})}
              >
                <View style={styles.radioButton}>
                  {formData.sandBedding === 'YES' && <View style={styles.radioButtonSelected} />}
                </View>
                <Text style={styles.radioButtonText}>Yes</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.radioButtonRow}
                onPress={() => setFormData({...formData, sandBedding: 'NO'})}
              >
                <View style={styles.radioButton}>
                  {formData.sandBedding === 'NO' && <View style={styles.radioButtonSelected} />}
                </View>
                <Text style={styles.radioButtonText}>No</Text>
              </TouchableOpacity>
            </View>
          </View>
          
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Procedure Done</Text>
            <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('procedureDone')}>
              <Text style={styles.dropdownButtonText}>{formData.procedureDone || "Select"}</Text>
              <Ionicons name="chevron-down" size={16} color="#6b7280" />
            </TouchableOpacity>
          </View>
          
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Leak Type</Text>
            <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('leak')}>
              <Text style={styles.dropdownButtonText}>{formData.leak || "Select"}</Text>
              <Ionicons name="chevron-down" size={16} color="#6b7280" />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* LEAK INFORMATION - Mainline Panel - Only show if "Main Line Leak" is selected */}
      {formData.leak === 'Main Line Leak' && (
        <View style={styles.panel}>
          <View style={styles.remarksLabelContainer}>
            <Text style={styles.remarksLabel}>Leak Information - Mainline</Text>
          </View>
          <View style={styles.panelContent}>
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Type of Leak</Text>
              <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('leakType')}>
                <Text style={styles.dropdownButtonText}>{formData.leakType || "Select"}</Text>
                <Ionicons name="chevron-down" size={16} color="#6b7280" />
              </TouchableOpacity>
            </View>
            
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Pipe Material</Text>
              <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('pipeMaterial')}>
                <Text style={styles.dropdownButtonText}>{formData.pipeMaterial || "Select"}</Text>
                <Ionicons name="chevron-down" size={16} color="#6b7280" />
              </TouchableOpacity>
            </View>
            
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Pipe Size</Text>
              <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('pipeSize')}>
                <Text style={styles.dropdownButtonText}>{formData.pipeSize || "Select"}</Text>
                <Ionicons name="chevron-down" size={16} color="#6b7280" />
              </TouchableOpacity>
            </View>
            
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Depth</Text>
              <TextInput
                style={styles.infoInput}
                value={formData.depth || "500"}
                onChangeText={(text) => setFormData({...formData, depth: text})}
                placeholder="DEPTH"
                placeholderTextColor="#9ca3af"
                keyboardType="numeric"
              />
            </View>
            
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Location of Leak</Text>
              <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('leakLocation')}>
                <Text style={styles.dropdownButtonText}>{formData.leakLocation || "Select"}</Text>
                <Ionicons name="chevron-down" size={16} color="#6b7280" />
              </TouchableOpacity>
            </View>
            
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Location of Leak (Others)</Text>
              <TextInput
                style={styles.infoInput}
                value={formData.leakLocationOthers || ""}
                onChangeText={(text) => setFormData({...formData, leakLocationOthers: text})}
                placeholder="LOCATION OF LEAK (OTHERS)"
                placeholderTextColor="#9ca3af"
              />
            </View>
          </View>
        </View>
      )}

      {/* LEAK INFORMATION - Serviceline Panel - Only show if "Service Line" is selected */}
      {formData.leak === 'Service Line' && (
        <View style={styles.panel}>
          <View style={styles.remarksLabelContainer}>
            <Text style={styles.remarksLabel}>Leak Information - Serviceline</Text>
          </View>
          <View style={styles.panelContent}>
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Depth [meters]</Text>
              <TextInput
                style={styles.infoInput}
                value={formData.servicelineDepth || "500"}
                onChangeText={(text) => setFormData({...formData, servicelineDepth: text})}
                placeholder="DEPTH [meters]"
                placeholderTextColor="#9ca3af"
                keyboardType="numeric"
              />
            </View>
            
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Pipe Material</Text>
              <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('servicelinePipeMaterial')}>
                <Text style={styles.dropdownButtonText}>{formData.servicelinePipeMaterial || "Select"}</Text>
                <Ionicons name="chevron-down" size={16} color="#6b7280" />
              </TouchableOpacity>
            </View>
            
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Pipe Size</Text>
              <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('servicelinePipeSize')}>
                <Text style={styles.dropdownButtonText}>{formData.servicelinePipeSize || "Select"}</Text>
                <Ionicons name="chevron-down" size={16} color="#6b7280" />
              </TouchableOpacity>
            </View>
            
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Location of Leak</Text>
              <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('servicelineLeakLocation')}>
                <Text style={styles.dropdownButtonText}>{formData.servicelineLeakLocation || "Select"}</Text>
                <Ionicons name="chevron-down" size={16} color="#6b7280" />
              </TouchableOpacity>
            </View>
            
            <View style={styles.fieldContainer}>
              <Text style={styles.fieldLabel}>Size of Leak [mm]</Text>
              <TextInput
                style={styles.infoInput}
                value={formData.servicelineSizeOfLeak || "13mm"}
                onChangeText={(text) => setFormData({...formData, servicelineSizeOfLeak: text})}
                placeholder="SIZE OF LEAK [mm]"
                placeholderTextColor="#9ca3af"
              />
            </View>
          </View>
        </View>
      )}

      {/* FLUSHING Panel */}
      <View style={styles.panel}>
        <View style={styles.remarksLabelContainer}>
          <Text style={styles.remarksLabel}>Flushing</Text>
        </View>
        <View style={styles.panelContent}>
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Flush Size [mm]</Text>
            <TextInput
              style={styles.infoInput}
              value={formData.flushSize || "500"}
              onChangeText={(text) => setFormData({...formData, flushSize: text})}
              placeholder="FLUSH SIZE [mm]"
              placeholderTextColor="#9ca3af"
              keyboardType="numeric"
            />
          </View>
          
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Flush Duration [mins]</Text>
            <TextInput
              style={styles.infoInput}
              value={formData.flushDuration || "1"}
              onChangeText={(text) => setFormData({...formData, flushDuration: text})}
              placeholder="FLUSH DURATION [mins]"
              placeholderTextColor="#9ca3af"
              keyboardType="numeric"
            />
          </View>

          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Flush Source</Text>
            <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('flushSource')}>
              <Text style={styles.dropdownButtonText}>{formData.flushSource || "Select"}</Text>
              <Ionicons name="chevron-down" size={16} color="#6b7280" />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* REMARKS Panel */}
      <View style={styles.panel}>
        <View style={styles.remarksLabelContainer}>
          <Text style={styles.remarksLabel}>Remarks</Text>
        </View>
        <View style={styles.panelContent}>
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Remarks (Optional)</Text>
            <TextInput
              style={styles.remarksInput}
              value={formData.remarks || ""}
              onChangeText={(text) => setFormData({...formData, remarks: text})}
              multiline
              placeholder="REMARKS (Optional)"
              placeholderTextColor="#9ca3af"
              textAlignVertical="top"
            />
          </View>
          
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Materials Used</Text>
            <TextInput
              style={styles.remarksInput}
              value={formData.materialsUsed || ""}
              onChangeText={(text) => setFormData({...formData, materialsUsed: text})}
              multiline
              placeholder="MATERIALS USED"
              placeholderTextColor="#9ca3af"
              textAlignVertical="top"
            />
          </View>
          
          <View style={styles.fieldContainer}>
            <Text style={styles.fieldLabel}>Weather Condition</Text>
            <TouchableOpacity style={styles.dropdownButton} onPress={() => openDropdown('weatherCondition')}>
              <Text style={styles.dropdownButtonText}>{formData.weatherCondition || "Select"}</Text>
              <Ionicons name="chevron-down" size={16} color="#6b7280" />
            </TouchableOpacity>
          </View>
        </View>
      </View>


      {/* Bottom Spacer */}
      <View style={styles.bottomSpacer} />
    </View>
  );


  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" translucent />

      {/* Header */}
      <AppHeader
        title="INVESTIGATION REPORT"
        onBackPress={onBackPress}
        showBackButton={true}
        showMenuButton={false}
        rightButton={
          <TouchableOpacity style={styles.mapButton} onPress={() => setShowMap(true)}>
            <Ionicons name="map" size={24} color="#6683F5" />
          </TouchableOpacity>
        }
      />
      
      {/* Navigation Tabs */}
      <View style={styles.tabContainer}>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'Form' && styles.activeTab]} 
          onPress={() => setActiveTab('Form')}
        >
          <Text style={[styles.tabText, activeTab === 'Form' && styles.activeTabText]}>Form</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'Logs' && styles.activeTab]} 
          onPress={() => setActiveTab('Logs')}
        >
          <Text style={[styles.tabText, activeTab === 'Logs' && styles.activeTabText]}>Logs</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'Attachments' && styles.activeTab]} 
          onPress={() => setActiveTab('Attachments')}
        >
          <Text style={[styles.tabText, activeTab === 'Attachments' && styles.activeTabText]}>Attachments</Text>
        </TouchableOpacity>
      </View>
      
      {/* Main Content */}
      <ScrollView style={styles.mainContent} showsVerticalScrollIndicator={false}>
        {activeTab === 'Form' && renderFormTab()}
        {activeTab === 'Logs' && (
          <View style={styles.tabContent}>
            <Text style={styles.transactionHistoryTitle}>Transaction History</Text>
            
            <View style={styles.logsContainer}>
              {data.dateReported && (
                <View style={styles.logEntry}>
                  <Text style={styles.logDateTime}>{data.dateReported}</Text>
                  <Text style={styles.logService}>Leak Report Investigation</Text>
                  <Text style={styles.logName}>{data.complainantName || 'N/A'}</Text>
                </View>
              )}
              
              {data.originalData?.dateDispatched && (
                <View style={styles.logEntry}>
                  <Text style={styles.logDateTime}>{new Date(data.originalData.dateDispatched).toLocaleString()}</Text>
                  <Text style={styles.logService}>Dispatch Assignment</Text>
                  <Text style={styles.logName}>System Dispatch</Text>
                </View>
              )}
              
              <View style={styles.logEntry}>
                <Text style={styles.logDateTime}>{new Date().toLocaleString()}</Text>
                <Text style={styles.logService}>Investigation Started</Text>
                <Text style={styles.logName}>Current User</Text>
              </View>
            </View>
          </View>
        )}
        {activeTab === 'Attachments' && (
          <View style={styles.tabContent}>
            <View style={styles.attachmentsContainer}>
              {data.leakImage1 && (
                <TouchableOpacity 
                  style={styles.attachmentCard}
                  onPress={() => openImageModal(data.leakImage1, 'Leak Photo 1')}
                  activeOpacity={0.9}
                >
                  <Image 
                    source={{ uri: data.leakImage1 }} 
                    style={styles.attachmentImage}
                    resizeMode="cover"
                  />
                  <View style={styles.imageLabelContainer}>
                    <Text style={styles.imageLabel}>Leak Photo 1</Text>
                  </View>
                  <View style={styles.imageExpandIcon}>
                    <Ionicons name="expand-outline" size={20} color="#ffffff" />
                  </View>
                </TouchableOpacity>
              )}
              
              {data.leakImage2 && (
                <TouchableOpacity 
                  style={styles.attachmentCard}
                  onPress={() => openImageModal(data.leakImage2, 'Leak Photo 2')}
                  activeOpacity={0.9}
                >
                  <Image 
                    source={{ uri: data.leakImage2 }} 
                    style={styles.attachmentImage}
                    resizeMode="cover"
                  />
                  <View style={styles.imageLabelContainer}>
                    <Text style={styles.imageLabel}>Leak Photo 2</Text>
                  </View>
                  <View style={styles.imageExpandIcon}>
                    <Ionicons name="expand-outline" size={20} color="#ffffff" />
                  </View>
                </TouchableOpacity>
              )}
              
              {data.landmarkImage && (
                <TouchableOpacity 
                  style={styles.attachmentCard}
                  onPress={() => openImageModal(data.landmarkImage, 'Location Landmark')}
                  activeOpacity={0.9}
                >
                  <Image 
                    source={{ uri: data.landmarkImage }} 
                    style={styles.attachmentImage}
                    resizeMode="cover"
                  />
                  <View style={styles.imageLabelContainer}>
                    <Text style={styles.imageLabel}>Location Landmark</Text>
                  </View>
                  <View style={styles.imageExpandIcon}>
                    <Ionicons name="expand-outline" size={20} color="#ffffff" />
                  </View>
                </TouchableOpacity>
              )}
              
              {!data.leakImage1 && !data.leakImage2 && !data.landmarkImage && (
                <View style={styles.emptyAttachments}>
                  <Ionicons name="images-outline" size={48} color="#d1d5db" />
                  <Text style={styles.emptyAttachmentsText}>No attachments available</Text>
                </View>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Map Modal */}
      {showMap && (
        <View style={styles.mapModal}>
          <View style={[styles.mapHeader, { paddingTop: headerPaddingTop }]}>
            <TouchableOpacity style={styles.mapBackButton} onPress={() => setShowMap(false)}>
              <Ionicons name="arrow-back" size={24} color="#6683F5" />
            </TouchableOpacity>
            <View style={styles.mapHeaderCenter}>
              <Text style={styles.mapTitle}>Location Map</Text>
            </View>
            <View style={styles.mapHeaderRight} />
          </View>
          <View style={styles.mapContent}>
            {transitionComplete ? memoizedMapView : (
              <View style={[styles.realMap, styles.mapPlaceholder]}>
                <ActivityIndicator size="large" color="#6683F5" />
              </View>
            )}
          </View>
        </View>
      )}

      {/* Dropdown Modal */}
      {dropdownVisible && (
        <View style={styles.dropdownOverlay}>
          <TouchableWithoutFeedback onPress={() => setDropdownVisible(false)}>
            <View style={styles.dropdownOverlayTouchable} />
          </TouchableWithoutFeedback>
          <View style={styles.dropdownContainer}>
            <View style={styles.dropdownHeader}>
              <Text style={styles.dropdownTitle}>Select</Text>
              <TouchableOpacity onPress={() => setDropdownVisible(false)} style={styles.dropdownCloseButton}>
                <Ionicons name="close" size={22} color="#374151" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.optionsList} showsVerticalScrollIndicator={false}>
              {dropdownOptions.map((opt) => {
                // Support both object options {label, value} and simple string options
                const optionLabel = (typeof opt === 'object' && opt !== null && 'label' in opt) ? opt.label : opt;
                const optionValue = (typeof opt === 'object' && opt !== null && 'value' in opt) ? opt.value : opt;
                const currentValue = resolveDropdownValue(dropdownField);
                const isNumericDropdown = dropdownField === 'dispatchStat' || dropdownField === 'moStatus';
                const isSelected = isNumericDropdown
                  ? Number(currentValue) === Number(optionValue)
                  : (String(currentValue) === String(optionValue) || (optionLabel === 'Select' && currentValue === ''));
                return (
                  <TouchableOpacity
                    key={String(optionValue) + optionLabel}
                    style={[styles.optionItem, isSelected && styles.optionItemSelected]}
                    onPress={() => selectDropdownOption(opt)}
                  >
                    <Text style={[styles.optionText, isSelected && styles.optionTextSelected]}>{optionLabel}</Text>
                    {isSelected && <Ionicons name="checkmark" size={18} color="#ffffff" />}
                  </TouchableOpacity>
                );
              })}
              <View style={{ height: 8 }} />
            </ScrollView>
          </View>
        </View>
      )}

      {/* Action Buttons */}
      <View style={styles.actionButtonContainer}>
        <TouchableOpacity 
          style={[
            styles.draftButton, 
            (isDraftSaving || !hasUnsavedChanges) && styles.disabledButton
          ]} 
          onPress={handleSaveDraft}
          disabled={isDraftSaving || isSubmitting || !hasUnsavedChanges}
        >
          {isDraftSaving ? (
            <ActivityIndicator size="small" color="#6683F5" />
          ) : (
            <>
              <Ionicons name="save-outline" size={16} color="#6683F5" style={{ marginRight: 6 }} />
              <Text style={styles.draftButtonText}>
                {!hasUnsavedChanges ? 'No Changes' : 'Save Draft'}
              </Text>
            </>
          )}
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={[styles.uploadButton, isSubmitting && styles.disabledButton]} 
          onPress={handleSaveReport}
          disabled={isSubmitting || isDraftSaving}
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Text style={styles.uploadButtonText}>Submit Report</Text>
          )}
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={[styles.backButton, (isSubmitting || isDraftSaving) && styles.disabledButton]} 
          onPress={onBackPress}
          disabled={isSubmitting || isDraftSaving}
        >
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>
      </View>

      {/* Report Status Indicator */}
      {reportStatus !== 'draft' && (
        <View style={styles.statusIndicator}>
          <Text style={styles.statusText}>
            Status: {reportStatus.charAt(0).toUpperCase() + reportStatus.slice(1)}
          </Text>
        </View>
      )}

      {/* Image Full View Modal */}
      <Modal
        visible={imageModalVisible}
        transparent={true}
        onRequestClose={closeImageModal}
        statusBarTranslucent
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.95)' }}>
          <ImageViewer
            imageUrls={selectedImage ? [{ 
              url: selectedImage.uri,
              props: {}
            }] : []}
            enableSwipeDown={true}
            onSwipeDown={closeImageModal}
            onClick={closeImageModal}
            renderHeader={() => (
              <View style={[styles.imageModalHeader, { paddingTop: insets.top + 10 }]}>
                <Text style={styles.imageModalTitle}>{selectedImage?.title}</Text>
                <TouchableOpacity onPress={closeImageModal} style={styles.imageModalCloseButton}>
                  <Ionicons name="close-circle" size={32} color="#ffffff" />
                </TouchableOpacity>
              </View>
            )}
            renderIndicator={() => null}
            backgroundColor="transparent"
            enableImageZoom={true}
            saveToLocalByLongPress={false}
            loadingRender={() => (
              <ActivityIndicator size="large" color="#6683F5" />
            )}
          />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  
  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  backButton: {
    padding: 8,
  },
  headerCenter: {
    alignItems: 'center',
    flex: 1,
  },
  appTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#000000',
    letterSpacing: 0.5,
  },
  mapButton: {
    padding: 8,
  },
  
  
  // Tab Navigation
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#ffffff',
  },
  activeTab: {
    backgroundColor: '#6683F5',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  activeTabText: {
    color: '#ffffff',
  },
  tabContent: {
    flex: 1,
  },
  tabPlaceholder: {
    fontSize: 16,
    color: '#6b7280',
    textAlign: 'center',
  },
  transactionHistoryTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1f2937',
    textAlign: 'center',
    marginBottom: 16,
    marginTop: 16,
  },
  logsContainer: {
    backgroundColor: '#ffffff',
  },
  logEntry: {
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  logDateTime: {
    fontSize: 14,
    color: '#6b7280',
    marginBottom: 4,
  },
  logService: {
    fontSize: 14,
    color: '#6683F5',
    fontWeight: '500',
    marginBottom: 4,
  },
  logName: {
    fontSize: 14,
    color: '#1f2937',
    fontWeight: '500',
  },
  attachmentsContainer: {
    backgroundColor: '#ffffff',
    marginTop: 16,
  },
  attachmentEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  attachmentInfo: {
    flex: 1,
  },
  attachmentInfoFull: {
    flex: 1,
  },
  attachmentTitle: {
    fontSize: 14,
    color: '#1f2937',
    fontWeight: '500',
    marginBottom: 8,
  },
  attachmentFilename: {
    fontSize: 14,
    color: '#6683F5',
    fontWeight: '500',
  },
  attachmentThumbnail: {
    width: 60,
    height: 40,
    borderRadius: 6,
    marginLeft: 12,
  },
  attachmentImage: {
    width: '100%',
    height: 220,
    borderRadius: 8,
    backgroundColor: '#f3f4f6',
  },
  emptyAttachments: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyAttachmentsText: {
    fontSize: 16,
    color: '#9ca3af',
    fontStyle: 'italic',
    marginTop: 12,
  },
  
  // Main Content
  mainContent: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  
  // Form Content
  formContent: {
    gap: 16,
  },
  
  // Panel
  panel: {
    backgroundColor: '#ffffff',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
    position: 'relative',
  marginTop: 28, // Slightly larger space for overlapping label
  },
  
  // Remarks Label Container - Overlapping design
  remarksLabelContainer: {
    position: 'absolute',
    top: -14,
    left: 12,
    zIndex: 1,
  },
  remarksLabel: {
    backgroundColor: '#6683F5',
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 3,
  },
  
  // Panel Content
  panelContent: {
    padding: 20,
  paddingTop: 24, // More space between label and first field
  },
  
  // Info Row
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  infoLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    width: 140,
  },
  infoColon: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginRight: 8,
  },
  
  // Field Container (vertical layout)
  fieldContainer: {
    marginBottom: 18,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  infoInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#374151',
    backgroundColor: '#ffffff',
  },
  
  // Dropdown Button
  dropdownButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#ffffff',
  },
  dropdownButtonText: {
    fontSize: 14,
    color: '#374151',
  },
  
  // Date Button
  dateButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#ffffff',
  },
  dateButtonText: {
    fontSize: 14,
    color: '#374151',
  },
  
  // Remarks Input
  remarksInput: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#374151',
    backgroundColor: '#ffffff',
    minHeight: 80,
  },
  
  // Search Input Container
  searchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#374151',
    backgroundColor: '#ffffff',
  },
  searchIcon: {
    position: 'absolute',
    right: 12,
  },
  infoDisplayText: {
    flex: 1,
    fontSize: 14,
    color: '#374151',
    fontWeight: '500',
    paddingVertical: 10,
  },
  
  // Footage Styles
  footageCategory: {
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  footageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  footageLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    flex: 1,
  },
  requiredAsterisk: {
    fontSize: 14,
    color: '#ef4444',
    fontWeight: '600',
  },
  footageStatus: {
    marginBottom: 12,
  },
  footageStatusText: {
    fontSize: 13,
    color: '#6b7280',
    fontStyle: 'italic',
  },
  footageActions: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  cameraButton: {
    backgroundColor: '#6683F5',
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  cameraButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  deleteButton: {
    backgroundColor: '#ef4444',
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  multiImageContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 12,
  },
  imageItemContainer: {
    position: 'relative',
  },
  imagePreviewContainer: {
    alignItems: 'center',
    padding: 4,
  },
  imagePreview: {
    width: 200,
    height: 150,
    borderRadius: 8,
    marginBottom: 8,
  },
  imagePreviewSmall: {
    width: 120,
    height: 90,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#e5e7eb',
  },
  imageIndexText: {
    fontSize: 11,
    color: '#6b7280',
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  imagePreviewText: {
    fontSize: 12,
    color: '#6b7280',
    textAlign: 'center',
  },
  deleteImageButton: {
    position: 'absolute',
    top: -8,
    right: -8,
    backgroundColor: '#ffffff',
    borderRadius: 12,
  },

  // Sequential Footage Styles
  progressContainer: {
    marginBottom: 20,
  },
  progressText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  progressBar: {
    height: 6,
    backgroundColor: '#e5e7eb',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#6683F5',
    borderRadius: 3,
  },
  currentStepContainer: {
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  currentStepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    flexWrap: 'wrap',
  },
  currentStepTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1e293b',
    marginRight: 8,
  },
  currentStepDescription: {
    fontSize: 14,
    color: '#64748b',
    marginRight: 4,
  },
  completedIcon: {
    marginLeft: 8,
  },
  completedText: {
    color: '#10b981',
    fontWeight: '600',
  },
  completedButton: {
    backgroundColor: '#10b981',
  },
  navigationContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  navButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 6,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  navButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginHorizontal: 4,
  },
  disabledButton: {
    backgroundColor: '#f9fafb',
    borderColor: '#e5e7eb',
  },
  disabledText: {
    color: '#9ca3af',
  },
  
  // Radio Button Styles
  radioButtonContainer: {
    flexDirection: 'row',
    gap: 24,
  },
  radioButtonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  radioButton: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#6b7280',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioButtonSelected: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#374151',
  },
  radioButtonText: {
    fontSize: 14,
    color: '#374151',
    fontWeight: '500',
  },

  // Nested Section Styles
  nestedSection: {
  marginTop: 12,
  },
  nestedHeader: {
    backgroundColor: '#6683F5',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
  marginBottom: 16, // More space between nested title and field
    alignSelf: 'flex-start',
  },
  nestedHeaderText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  
  // Bottom Spacer
  bottomSpacer: {
    height: 16,
  },
  
  // Action Buttons
  actionButtonContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingBottom: 16,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    gap: 8,
    flexWrap: 'wrap',
  },
  draftButton: {
    flex: 1,
    backgroundColor: '#ffffff',
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: '#6683F5',
    minWidth: 100,
  },
  draftButtonText: {
    color: '#6683F5',
    fontSize: 14,
    fontWeight: '600',
  },
  uploadButton: {
    flex: 2,
    backgroundColor: '#6683F5',
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 120,
  },
  uploadButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  backButton: {
    flex: 1,
    backgroundColor: '#6b7280',
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 80,
  },
  backButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  disabledButton: {
    opacity: 0.6,
  },
  
  // Status Indicator
  statusIndicator: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    backgroundColor: '#f0f9ff',
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0369a1',
    textAlign: 'center',
  },

  // Map Modal Styles
  mapModal: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#ffffff',
    zIndex: 1000,
  },
  mapHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  mapBackButton: {
    padding: 8,
  },
  mapHeaderCenter: {
    alignItems: 'center',
    flex: 1,
  },
  mapTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#000000',
    letterSpacing: 0.5,
  },
  mapHeaderRight: {
    width: 40, // Same width as back button for centering
  },
  mapContent: {
    flex: 1,
  },
  realMap: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  mapPlaceholder: {
    backgroundColor: '#f3f4f6',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Dropdown modal styles
  dropdownOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.25)',
    zIndex: 2000,
    justifyContent: 'flex-end',
  },
  dropdownOverlayTouchable: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  dropdownContainer: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    paddingBottom: 12,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderColor: '#e5e7eb',
  },
  dropdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  dropdownTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1f2937',
  },
  dropdownCloseButton: {
    padding: 6,
  },
  optionsList: {
    maxHeight: 320,
  },
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    marginBottom: 8,
    backgroundColor: '#ffffff',
  },
  optionItemSelected: {
    backgroundColor: '#6683F5',
    borderColor: '#6683F5',
  },
  optionText: {
    fontSize: 14,
    color: '#374151',
    fontWeight: '500',
  },
  optionTextSelected: {
    color: '#ffffff',
  },

  // Image Modal Styles
  imageModalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
  },
  imageModalHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 15,
    zIndex: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  imageModalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#ffffff',
    flex: 1,
  },
  imageModalCloseButton: {
    padding: 5,
  },
  imageModalContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreenImage: {
    width: screenWidth,
    height: screenHeight * 0.75,
  },
  imageModalFooter: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  imageModalHint: {
    fontSize: 14,
    color: '#9ca3af',
    fontStyle: 'italic',
  },

  // Attachment Card Styles
  attachmentCard: {
    position: 'relative',
    borderRadius: 12,
    marginBottom: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  imageLabelContainer: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: '#6683F5',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  imageLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#ffffff',
    letterSpacing: 0.3,
  },
  imageExpandIcon: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderRadius: 20,
    padding: 8,
  },

});
