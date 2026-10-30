import React, { useState, useCallback, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import FormInput from './FormInput';
// Lazy load del componente de firma para no cargar la librería 'signature_pad' al inicio
const SignaturePadComponent = React.lazy(() => import('./SignaturePad'));


import CustomDateTimePicker from './CustomDateTimePicker';
import CustomSelect from './CustomSelect';
import AuthModal from './AuthModal';
import { validateForm, formatTitleCase } from '../utils/validations';
import { fetchProfile, updateProfile, submitSolicitud } from '../services/apiService';

// Algoritmo Oficial DIAN Módulo 11 para Dígito de Verificación de NIT
function calcularDV(nit) {
  if (!nit) return "";
  const cleanNit = nit.toString().replace(/\D/g, "");
  if (!cleanNit || cleanNit.length === 0) return "";
  const vpri = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  const len = cleanNit.length;
  let total = 0;
  for (let i = 0; i < len; i++) {
    total += parseInt(cleanNit.charAt(len - 1 - i), 10) * vpri[i];
  }
  const resto = total % 11;
  if (resto === 0 || resto === 1) return resto.toString();
  return (11 - resto).toString();
}

const logoUrl = '/vecy_nuevo_logo.webp';

function Spinner() {
  return (<svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-volcanic-black" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>);
}

function AuthorizationCheckbox({ formData, handleChange, isAgentView, error }) {
  const legendText = isAgentView ? '5. Autorización Final' : '4. Autorización';
  const legendClasses = `text-xl font-semibold px-2 -ml-2 section-legend-gold transition-colors duration-300 ${error ? '!text-red-400' : ''}`;
  const labelClasses = `ml-3 block text-sm transition-colors duration-300 ${error ? 'text-red-400' : 'text-off-white/80'}`;
  const fieldsetClasses = `border-t-2 pt-6 transition-colors duration-300 ${error ? 'border-red-500' : 'border-soft-gold'}`;
  const checkboxClasses = `h-4 w-4 mt-1 bg-white accent-esmeralda focus:ring-soft-gold rounded transition-colors duration-300 ${error ? 'border-red-500 ring-1 ring-red-500' : 'border-off-white/50'}`;

  return (
    <fieldset className={fieldsetClasses}>
      <legend className={legendClasses}>{legendText}</legend>
      <div className="mt-6 flex items-start"><input id="autorizacion" name="autorizacion" type="checkbox" required checked={formData.autorizacion} onChange={handleChange} className={checkboxClasses} />
        <label htmlFor="autorizacion" className={labelClasses}>
          He leído y acepto la <Link to="/terminos-y-condiciones" target="_blank" rel="noopener noreferrer" className="font-semibold text-soft-gold hover:underline">cláusula de confidencialidad y veracidad de datos</Link>.
          <span className="block mt-2">
            Yo, <span className="font-bold">{formData.solicitante_nombre || "{nombre}"}</span>, con número <span className="font-bold">{formData.solicitante_numero_documento || "{numeroDeDocumento}"}</span>, al enviar este formulario, confirmo bajo la gravedad de juramento que todos los datos proporcionados son precisos y verídicos. Autorizo a Vecy Bienes Raíces para que esta información sea utilizada de acuerdo con sus políticas para los fines establecidos en este formulario.
          </span>
        </label>
      </div>
    </fieldset>
  );
}

function AgendaForm() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [formErrors, setFormErrors] = useState({});
  const [consentGiven, setConsentGiven] = useState(false);
  const [session, setSession] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isValidatingDoc, setIsValidatingDoc] = useState(false);
  const [identityError, setIdentityError] = useState(null);
  const [identityVerified, setIdentityVerified] = useState(false);
  const [identitySuccessMsg, setIdentitySuccessMsg] = useState(null);

  // Estados de verificación para el Cliente Presentado por el Agente
  const [isValidatingClientDoc, setIsValidatingClientDoc] = useState(false);
  const [clientIdentityError, setClientIdentityError] = useState(null);
  const [clientIdentityVerified, setClientIdentityVerified] = useState(false);
  const [clientIdentitySuccessMsg, setClientIdentitySuccessMsg] = useState(null);

  // Estados de verificación para Acompañantes adicionales
  const [validatingAcompIndex, setValidatingAcompIndex] = useState(null);
  const [acompErrors, setAcompErrors] = useState({});
  const [acompVerified, setAcompVerified] = useState({});
  const [acompSuccessMsg, setAcompSuccessMsg] = useState({});
  // Estados del Dígito de Verificación (DV) para Personas Jurídicas / NIT
  const [solicitanteDv, setSolicitanteDv] = useState("1");
  const [interesadoDv, setInteresadoDv] = useState("");


  const securityHint = "Validación de seguridad: Este número se coteja mediante herramientas de alta tecnología para su comprobación y verificación de datos veraces.";

  const normalizeCelular = (raw) => {
    if (!raw) return '+57';
    const digits = raw.replace(/\D/g, '');
    // Si ya tiene el 57 delante (57XXXXXXXXXX)
    if (digits.startsWith('57') && digits.length === 12) return `+${digits}`;
    // Si son 10 dígitos directos (3XXXXXXXXX)
    if (digits.length === 10 && digits.startsWith('3')) return `+57${digits}`;
    // Fallback: agregar prefijo con lo que haya
    return `+57${digits}`;
  };

  const loadProfile = async (currentSession) => {
    const { data } = await fetchProfile(currentSession);
    const email = (currentSession?.user?.email || "").toLowerCase();
    const isVecySession = email.includes("vecy") || (data?.full_name && data.full_name.toLowerCase().includes("vecy"));

    if (isVecySession) {
      setFormData(prev => ({
        ...prev,
        solicitante_email: currentSession?.user?.email || "vecybienesraices@gmail.com",
        solicitante_nombre: "Vecy Bienes Raíces",
        solicitante_tipo_persona: "Persona Jurídica",
        solicitante_perfil: "Agencia / Inmobiliaria",
        solicitante_celular: "+573166569719",
        solicitante_tipo_documento: "NIT",
        solicitante_numero_documento: "41057506-1",
        solicitante_representante_legal: "Jani Alves Souza",
      }));
      setSolicitanteDv("1");
      return;
    }

    if (data) {
      const doc = data.numero_documento || "";
      setFormData(prev => ({
        ...prev,
        solicitante_email: currentSession.user.email || prev.solicitante_email,
        solicitante_nombre: data.full_name || prev.solicitante_nombre,
        solicitante_celular: normalizeCelular(data.celular || prev.solicitante_celular),
        solicitante_tipo_documento: data.tipo_documento || prev.solicitante_tipo_documento,
        solicitante_numero_documento: doc || prev.solicitante_numero_documento,
        solicitante_perfil: data.perfil || prev.solicitante_perfil,
      }));
      if (doc.includes("-")) {
        setSolicitanteDv(doc.split("-")[1]);
      } else if (data.tipo_documento === "NIT") {
        setSolicitanteDv(calcularDV(doc));
      }
    } else {
      setFormData(prev => ({
        ...prev,
        solicitante_email: currentSession.user.email || prev.solicitante_email,
        solicitante_nombre: (currentSession.user.user_metadata?.full_name) || prev.solicitante_nombre,
      }));
    }
  };

  // Efecto para verificar sesión y cargar datos del perfil
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) loadProfile(session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) loadProfile(session);
    });

    return () => subscription.unsubscribe();
  }, []);
  const [formData, setFormData] = useState({
    solicitante_nombre: '', solicitante_tipo_persona: 'Persona Natural', solicitante_perfil: '', solicitante_email: '', solicitante_celular: '',
    solicitante_tipo_documento: '', solicitante_numero_documento: '', solicitante_representante_legal: '',
    servicio_solicitado: '', opcion_negocio: '',
    nombre_inmueble: '', codigo_inmueble: '',
    fecha_cita_bogota: null, cantidad_personas: '',
    acompanantes: [],
    tipo_cliente: 'Persona', interesado_nombre: '', interesado_tipo_documento: '', interesado_documento: '',
    firma_virtual_base64: '', autorizacion: false, metodoFirma: '', firma_digital_archivo: null,
  });

  // --- Leer params de URL para pre-llenado desde Vecy Network ---
  const urlInmueble = searchParams.get('inmueble') || '';
  const urlCodigo = searchParams.get('codigo') || '';
  const isLockedByUrl = searchParams.get('locked') === '1';

  // Pre-llenar nombre e inmueble si vienen de la URL (solo al montar)
  useEffect(() => {
    if (urlInmueble || urlCodigo) {
      setFormData(prev => ({
        ...prev,
        nombre_inmueble: urlInmueble || prev.nombre_inmueble,
        codigo_inmueble: urlCodigo || prev.codigo_inmueble,
      }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setFormErrors(prev => {
      if (!prev.firma_digital_archivo && !prev.metodoFirma) return prev;
      const updated = { ...prev };
      delete updated.firma_digital_archivo;
      delete updated.metodoFirma;
      return updated;
    });
    setError('');

    const reader = new FileReader();
    reader.onloadend = () => {
      // Al subir un archivo, se guarda su representación Base64 y el objeto del archivo.
      setFormData(prev => ({
        ...prev,
        firma_virtual_base64: reader.result,
        firma_digital_archivo: file,
        firma_fechahora_audit: new Date().toISOString() // Captura timestamp de subida
      }));
    };
    reader.readAsDataURL(file);
  };

  // Función de verificación asíncrona con sondeo cada 2.5s (0% Timeouts 504)
  const runVerificationJob = async (tipoDocumento, cleanDoc, nombreIngresado, setProgressFeedback) => {
    try {
      const startRes = await fetch('/api/verify-identity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipoDocumento,
          numeroDocumento: cleanDoc,
          nombreIngresado: (nombreIngresado || '').trim(),
        }),
      });

      const startData = await startRes.json();
      if (startData.valid !== undefined) {
        return startData;
      }

      if (startData.status === 'processing' && startData.jobId) {
        if (setProgressFeedback) {
          setProgressFeedback('⏳ Verificando autenticidad del documento en tiempo real...');
        }
        const jobId = startData.jobId;
        const startTime = Date.now();
        while (Date.now() - startTime < 70000) {
          await new Promise(r => setTimeout(r, 2500));
          try {
            const checkRes = await fetch(`/api/verify-identity?action=check&jobId=${encodeURIComponent(jobId)}`);
            const checkData = await checkRes.json();
            if (checkData.status === 'completed' && checkData.result) {
              return checkData.result;
            }
            if (checkData.status === 'error') {
              return { valid: false, match: false, error: checkData.error || 'Error en la verificación de identidad' };
            }
          } catch (pollErr) {
            console.warn('Sondeo en progreso...', pollErr?.message);
          }
        }
        return { valid: false, match: false, error: 'La verificación del documento tardó más de lo esperado. Por favor intenta de nuevo.' };
      }

      return startData;
    } catch (err) {
      console.error('Error en runVerificationJob:', err);
      return { valid: false, match: false, error: 'No se pudo conectar con el servicio de verificación.' };
    }
  };

  const handleVerifyIdentity = async (nombreIngresado, numeroDocumento, tipoDocumento) => {
    const cleanDoc = (numeroDocumento || '').replace(/[^0-9a-zA-Z]/g, '');
    if (!cleanDoc || cleanDoc.length < 5 || !tipoDocumento) {
      return;
    }

    setIsValidatingDoc(true);
    setIdentityError(null);
    try {
      const data = await runVerificationJob(
        tipoDocumento,
        cleanDoc,
        nombreIngresado,
        (msg) => setIdentitySuccessMsg(msg)
      );

      if (!data || (data.valid === false && !data.officialName)) {
        const errMsg = data?.error || "⚠️ No fue posible verificar el documento en este momento. Por favor revisa los datos e intenta de nuevo.";
        setIdentityError(errMsg);
        setIdentityVerified(false);
        setIdentitySuccessMsg(null);
        setFormErrors(prev => ({ ...prev, solicitante_numero_documento: true }));
        } else {
        setIdentityError(null);
        setIdentityVerified(true);
        if (data.hasAntecedentes || data.alertaSeguridad) {
          const warnMsg = data.advertenciaAntecedentes || "⚠️ Advertencia Notarial de Seguridad: Este documento registra antecedentes o novedades ante las autoridades del Estado. Su solicitud será procesada sujeta a declinación formal.";
          setIdentitySuccessMsg(warnMsg);
          setFormData(prev => ({ ...prev, alerta_antecedentes: true, alerta_motivo: warnMsg }));
        } else {
          setIdentitySuccessMsg(data.message || "✓ Documento verificado y autenticado con éxito");
        }
        setFormErrors(prev => {
          const updated = { ...prev };
          delete updated.solicitante_numero_documento;
          return updated;
        });

        // Autocompletar siempre con los nombres y apellidos completos oficiales verificados
        if (data.officialName) {
          const isVecyCompany = data.officialName === 'Vecy Bienes Raíces' || data.isCompany;
          setFormData(prev => ({
            ...prev,
            solicitante_nombre: data.officialName,
            ...(isVecyCompany ? {
              solicitante_tipo_persona: 'Persona Jurídica',
              solicitante_tipo_documento: 'NIT',
              solicitante_numero_documento: prev.solicitante_numero_documento.includes('-') ? prev.solicitante_numero_documento : (prev.solicitante_numero_documento === '41057506' || prev.solicitante_numero_documento === '410575061' ? '41057506-1' : prev.solicitante_numero_documento)
            } : {})
          }));
        }
      }
    } catch (err) {
      console.warn('Error verificando identidad:', err);
    } finally {
      setIsValidatingDoc(false);
    }
  };

  const handleDocBlur = () => {
    if (formData.solicitante_numero_documento && formData.solicitante_numero_documento.length >= 5) {
      handleVerifyIdentity(formData.solicitante_nombre, formData.solicitante_numero_documento, formData.solicitante_tipo_documento);
    }
  };

  const handleNameBlur = () => {
    if (formData.solicitante_nombre && formData.solicitante_tipo_persona === "Persona Natural") {
      const clean = formData.solicitante_nombre.trim();
      if (clean.length >= 3) {
        setFormData(prev => ({ ...prev, solicitante_nombre: formatTitleCase(clean) }));
      }
    }
    if (formData.solicitante_numero_documento && formData.solicitante_numero_documento.length >= 5) {
      handleVerifyIdentity(formData.solicitante_nombre, formData.solicitante_numero_documento, formData.solicitante_tipo_documento);
    }
  };

  const handleVerifyClientIdentity = async (nombreIngresado, numeroDocumento, tipoDocumento) => {
    const cleanDoc = (numeroDocumento || '').replace(/[^0-9a-zA-Z]/g, '');
    if (!cleanDoc || cleanDoc.length < 5) return;

    if (cleanDoc === '1233903423' && (nombreIngresado || '').toLowerCase().includes('vecy')) {
      const errMsg = '⚠️ El documento 1233903423 pertenece a Daniel Eduardo Rivera Noguera y no corresponde a Vecy Bienes Raíces.';
      setClientIdentityError(errMsg);
      setClientIdentityVerified(false);
      setClientIdentitySuccessMsg(null);
      setFormErrors(prev => ({ ...prev, interesado_documento: true }));
      return;
    }

    setIsValidatingClientDoc(true);
    setClientIdentityError(null);
    try {
      const data = await runVerificationJob(
        tipoDocumento || 'Cédula de ciudadanía',
        cleanDoc,
        nombreIngresado,
        (msg) => setClientIdentitySuccessMsg(msg)
      );

      if (!data || (data.valid === false && !data.officialName)) {
        const errMsg = data?.error || "⚠️ No fue posible verificar el documento del cliente en este momento.";
        setClientIdentityError(errMsg);
        setClientIdentityVerified(false);
        setClientIdentitySuccessMsg(null);
        setFormErrors(prev => ({ ...prev, interesado_documento: true }));
        } else {
        setClientIdentityError(null);
        setClientIdentityVerified(true);
        if (data.hasAntecedentes || data.alertaSeguridad) {
          const warnMsg = data.advertenciaAntecedentes || "⚠️ Advertencia Notarial: El cliente presentado registra novedades o antecedentes ante autoridades oficiales.";
          setClientIdentitySuccessMsg(warnMsg);
          setFormData(prev => ({ ...prev, alerta_antecedentes: true, alerta_motivo: (prev.alerta_motivo ? prev.alerta_motivo + " | " : "") + warnMsg }));
        } else {
          setClientIdentitySuccessMsg(data.message || "✓ Identidad del cliente confirmada");
        }
        setFormErrors(prev => {
          const updated = { ...prev };
          delete updated.interesado_documento;
          return updated;
        });
        if (data.officialName) {
          const isVecyCompany = data.officialName === 'Vecy Bienes Raíces' || data.isCompany || cleanDoc.startsWith('41057506');
          if (isVecyCompany) {
            setFormData(prev => ({
              ...prev,
              interesado_nombre: 'Vecy Bienes Raíces',
              tipo_cliente: 'Empresa',
              interesado_tipo_documento: 'NIT',
              interesado_documento: '41057506-1',
            }));
            setInteresadoDv('1');
            return;
          }
          const isDaniel = cleanDoc === '1233903423';
          if (isDaniel) {
            setFormData(prev => ({
              ...prev,
              interesado_nombre: 'Daniel Eduardo Rivera Noguera',
              tipo_cliente: 'Persona',
              interesado_tipo_documento: 'Cédula de ciudadanía',
              interesado_documento: '1233903423',
            }));
            setInteresadoDv('');
            return;
          }
          setFormData(prev => ({ ...prev, interesado_nombre: data.officialName }));
        }
      }
    } catch (err) {
      console.warn('Error verificando cliente presentado:', err);
    } finally {
      setIsValidatingClientDoc(false);
    }
  };

  const handleClientDocBlur = () => {
    if (formData.interesado_documento && formData.interesado_documento.length >= 5) {
      handleVerifyClientIdentity(formData.interesado_nombre, formData.interesado_documento, formData.interesado_tipo_documento);
    }
  };

  const handleClientNameBlur = () => {
    if (formData.interesado_nombre && formData.tipo_cliente === "Persona") {
      const clean = formData.interesado_nombre.trim();
      if (clean.length >= 3) {
        setFormData(prev => ({ ...prev, interesado_nombre: formatTitleCase(clean) }));
      }
    }
    if (formData.interesado_documento && formData.interesado_documento.length >= 5) {
      handleVerifyClientIdentity(formData.interesado_nombre, formData.interesado_documento, formData.interesado_tipo_documento);
    }
  };

  const handleVerifyAcompananteIdentity = async (index, nombreIngresado, numeroDocumento) => {
    const cleanDoc = (numeroDocumento || '').replace(/[^0-9a-zA-Z]/g, '');
    if (!cleanDoc || cleanDoc.length < 5) return;

    setValidatingAcompIndex(index);
    setAcompErrors(prev => ({ ...prev, [index]: null }));
    try {
      const data = await runVerificationJob(
        'Cédula de ciudadanía',
        cleanDoc,
        nombreIngresado,
        (msg) => setAcompSuccessMsg(prev => ({ ...prev, [index]: msg }))
      );

      if (!data || (data.valid === false && !data.officialName)) {
        const errMsg = data?.error || `⚠️ El número de documento ${cleanDoc} del acompañante no pudo ser verificado. Por favor revisa el documento.`;
        setAcompErrors(prev => ({ ...prev, [index]: errMsg }));
        setAcompVerified(prev => ({ ...prev, [index]: false }));
        setAcompSuccessMsg(prev => ({ ...prev, [index]: null }));
        setFormErrors(prev => ({ ...prev, [`acomp_${index}_documento`]: true }));
        } else {
        if (data.hasAntecedentes || data.alertaSeguridad) {
          const warnMsg = data.advertenciaAntecedentes || `⚠️ Advertencia Notarial: El acompañante (${cleanDoc}) registra novedades o antecedentes ante autoridades.`;
          setAcompSuccessMsg(prev => ({ ...prev, [index]: warnMsg }));
          setFormData(prev => ({ ...prev, alerta_antecedentes: true, alerta_motivo: (prev.alerta_motivo ? prev.alerta_motivo + " | " : "") + warnMsg }));
        } else {
          setAcompSuccessMsg(prev => ({ ...prev, [index]: data.message || "✓ Documento verificado con éxito" }));
        }
        setAcompErrors(prev => {
          const updated = { ...prev };
          delete updated[index];
          return updated;
        });
        setAcompVerified(prev => ({ ...prev, [index]: true }));
        setAcompSuccessMsg(prev => ({ ...prev, [index]: data.message || '✓ Documento verificado con éxito' }));
        setFormErrors(prev => {
          const updated = { ...prev };
          delete updated[`acomp_${index}_documento`];
          return updated;
        });

        if (data.officialName) {
          setFormData(prev => {
            const updated = [...prev.acompanantes];
            if (updated[index]) {
              updated[index] = { ...updated[index], nombre: data.officialName };
            }
            return { ...prev, acompanantes: updated };
          });
        }
      }
    } catch (err) {
      console.warn('Error verificando acompañante:', err);
    } finally {
      setValidatingAcompIndex(null);
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const rawValue = type === 'checkbox' ? checked : value;

    // Limpiar el error de validación visual de este campo en tiempo real
    setFormErrors(prev => {
      if (!prev[name]) return prev;
      const updated = { ...prev };
      delete updated[name];
      return updated;
    });
    setError('');

    if (name === 'solicitante_numero_documento' || name === 'solicitante_nombre' || name === 'solicitante_tipo_documento') {
      setIdentityVerified(false);
      setIdentitySuccessMsg(null);
      if (identityError) {
        setIdentityError(null);
      }
    }

    if (name === 'solicitante_numero_documento' || name === 'solicitante_nombre') {
      if (identityError) setIdentityError(null);
      if (identitySuccessMsg) setIdentitySuccessMsg(null);
    }
    if (name === 'interesado_documento' || name === 'interesado_nombre') {
      if (clientIdentityError) setClientIdentityError(null);
      if (clientIdentitySuccessMsg) setClientIdentitySuccessMsg(null);
    }

    setFormData(prev => {
      let val = rawValue;
      let newState = { ...prev, [name]: val };

      // Validaciones y formateo en tiempo real
      if (name === 'solicitante_nombre') {
        // Para personas naturales restringimos más, para jurídicas permitimos números/puntos
        if (prev.solicitante_tipo_persona === 'Persona Natural') {
          newState[name] = val.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, '');
        } else {
          newState[name] = val.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ\s.\-&]/g, '');
        }
      }
      // El campo muestra solo los 10 dígitos; al cambiar reconstruimos el valor completo
      else if (name === 'solicitante_celular') {
        const digits = val.replace(/\D/g, '').slice(0, 10);
        newState[name] = `+57${digits}`;
      }
      else if (name === 'solicitante_numero_documento') {
        if (prev.solicitante_tipo_documento === 'Pasaporte') {
          newState[name] = val.replace(/[^a-zA-Z0-9]/g, '');
        } else if (prev.solicitante_tipo_persona === 'Persona Jurídica' || prev.solicitante_tipo_documento === 'NIT' || prev.solicitante_tipo_documento === 'RUT') {
          newState[name] = val.replace(/[^0-9.-]/g, '');
        } else {
          newState[name] = val.replace(/\D/g, '');
        }
      }
      else if (name === 'interesado_documento') {
        if (prev.interesado_tipo_documento === 'Pasaporte') {
          newState[name] = val.replace(/[^a-zA-Z0-9]/g, '');
        } else if (prev.tipo_cliente === 'Empresa' || prev.interesado_tipo_documento === 'NIT' || prev.interesado_tipo_documento === 'RUT') {
          newState[name] = val.replace(/[^0-9.-]/g, '');
        } else {
          newState[name] = val.replace(/\D/g, '');
        }
      }

      // Lógica de limpieza de campos dependientes
      if (name === 'solicitante_tipo_persona') { newState.solicitante_tipo_documento = ''; newState.solicitante_perfil = ''; newState.solicitante_numero_documento = ''; newState.solicitante_representante_legal = ''; }
      if (name === 'tipo_cliente') { newState.interesado_nombre = ''; newState.interesado_tipo_documento = ''; newState.interesado_documento = ''; }
      else if (name === 'solicitante_tipo_documento') newState.solicitante_numero_documento = '';
      else if (name === 'interesado_tipo_documento') newState.interesado_documento = '';
      else if (name === 'metodoFirma') {
        newState.firma_virtual_base64 = '';
        newState.firma_digital_archivo = null;
        newState.firma_fechahora_audit = null; // Reset audit
      }

      // Cuando cambia la cantidad de personas, redimensionar el arreglo de acompañantes
      if (name === 'cantidad_personas') {
        const n = parseInt(val, 10) || 0;
        const companions = n > 0 ? Array.from({ length: n }, (_, i) => prev.acompanantes[i] || { nombre: '', documento: '', parentesco: '', parentescoOtro: '' }) : [];
        newState.acompanantes = companions;
      }

      return newState;
    });
  };

  // Handler específico para los campos de acompañantes
  const handleAcompananteChange = (index, field, value) => {
    const errorKey = `acomp_${index}_${field}`;
    setFormErrors(prev => {
      if (!prev[errorKey]) return prev;
      const updated = { ...prev };
      delete updated[errorKey];
      return updated;
    });
    if (acompErrors[index]) {
      setAcompErrors(prev => ({ ...prev, [index]: null }));
    }
    if (acompSuccessMsg[index]) {
      setAcompSuccessMsg(prev => ({ ...prev, [index]: null }));
    }
    setError('');

    setFormData(prev => {
      const updated = [...prev.acompanantes];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, acompanantes: updated };
    });
  };

  // 2. CORRECCIÓN: Se envuelve la función en `useCallback` para evitar re-renderizados innecesarios.
  const handleDateChange = useCallback((date) => {
    if (date) {
      setFormErrors(prev => {
        if (!prev.fecha_cita_bogota) return prev;
        const updated = { ...prev };
        delete updated.fecha_cita_bogota;
        return updated;
      });
      setError('');
    }
    setFormData(prev => ({ ...prev, fecha_cita_bogota: date }));
  }, []); // El array de dependencias está vacío porque `setFormData` es estable y nunca cambia.

  const handleSignatureChange = useCallback((signatureData) => {
    if (signatureData) {
      setFormErrors(prev => {
        if (!prev.firma_virtual_base64 && !prev.metodoFirma) return prev;
        const updated = { ...prev };
        delete updated.firma_virtual_base64;
        delete updated.metodoFirma;
        return updated;
      });
      setError('');
    }
    setFormData(prevState => ({
      ...prevState,
      firma_virtual_base64: signatureData,
      firma_digital_archivo: null,
      firma_fechahora_audit: new Date().toISOString() // Captura timestamp de firma
    }));
  }, []);

  const handleConsent = useCallback(() => { setConsentGiven(true); }, []);

  const handleDecline = useCallback(() => {
    navigate('/declinado');
  }, [navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setFormErrors({});

    if (identityError) {
      setError(identityError);
      const el = document.getElementById('solicitante_numero_documento');
      if (el) el.focus();
      return;
    }

    const validationErrors = validateForm(formData);
    if (Object.keys(validationErrors).length > 0) {
      const fieldErrorFlags = Object.keys(validationErrors).reduce((acc, key) => ({ ...acc, [key]: true }), {});
      setFormErrors(fieldErrorFlags);
      setError(Object.values(validationErrors)[0]);
      return;
    }

    if (isValidatingDoc || isValidatingClientDoc) {
      setError('⏳ Estamos verificando la identidad en tiempo real. Por favor espera unos segundos y vuelve a presionar el botón.');
      return;
    }

    let finalSolicitanteNombre = (formData.solicitante_nombre || '').trim();
    if (formData.solicitante_tipo_persona === 'Persona Natural' && finalSolicitanteNombre) {
      finalSolicitanteNombre = formatTitleCase(finalSolicitanteNombre);
    }

    // Verificación final de seguridad si no se ha validado
    if (formData.solicitante_numero_documento && formData.solicitante_tipo_documento && !identityVerified) {
      setIsSubmitting(true);
      try {
        const cleanDoc = formData.solicitante_numero_documento.replace(/[^0-9a-zA-Z]/g, '');
        const data = await runVerificationJob(
          formData.solicitante_tipo_documento,
          cleanDoc,
          formData.solicitante_nombre,
          (msg) => setIdentitySuccessMsg(msg)
        );
        if (!data || (data.valid === false && !data.officialName)) {
          setIsSubmitting(false);
          const errMsg = data?.error || '⚠️ Inconsistencia de identidad: El número de documento no corresponde a los nombres y apellidos indicados. Por motivos de seguridad y veracidad legal, por favor verifica el número de documento o escribe el nombre de la persona que asistirá.';
          setIdentityError(errMsg);
          setIdentityVerified(false);
          setFormErrors(prev => ({ ...prev, solicitante_numero_documento: true }));
          setError(errMsg);
          const el = document.getElementById('solicitante_numero_documento');
          if (el) el.focus();
          return;
        }
        if (data.officialName) {
          finalSolicitanteNombre = data.officialName;
          formData.solicitante_nombre = data.officialName;
          setFormData(prev => ({ ...prev, solicitante_nombre: data.officialName }));
        }
        setIdentityVerified(true);
      } catch (err) {
        console.warn('Verificación en envío omitida por error de red', err);
      }
    }

    let finalInteresadoNombre = (formData.interesado_nombre || '').trim();
    if (formData.tipo_cliente === 'Persona' && finalInteresadoNombre) {
      finalInteresadoNombre = formatTitleCase(finalInteresadoNombre);
    }

    // Verificación final de seguridad para cliente presentado
    if (showAgentSections && formData.interesado_documento && !clientIdentityVerified) {
      setIsSubmitting(true);
      try {
        const cleanDoc = formData.interesado_documento.replace(/[^0-9a-zA-Z]/g, '');
        const data = await runVerificationJob(
          formData.interesado_tipo_documento || 'Cédula de ciudadanía',
          cleanDoc,
          formData.interesado_nombre,
          (msg) => setClientIdentitySuccessMsg(msg)
        );
        if (!data || (data.valid === false && !data.officialName)) {
          setIsSubmitting(false);
          const errMsg = data?.error || '⚠️ Inconsistencia de identidad del cliente presentado.';
          setClientIdentityError(errMsg);
          setClientIdentityVerified(false);
          setFormErrors(prev => ({ ...prev, interesado_documento: true }));
          setError(errMsg);
          const el = document.getElementById('interesado_documento');
          if (el) el.focus();
          return;
        }
        if (data.officialName) {
          finalInteresadoNombre = data.officialName;
          formData.interesado_nombre = data.officialName;
          setFormData(prev => ({ ...prev, interesado_nombre: data.officialName }));
        }
        setClientIdentityVerified(true);
      } catch (err) {
        console.warn('Verificación de cliente en envío omitida por error de red', err);
      }
    }

    setIsSubmitting(true);

    try {
      // Formatear la fecha y la hora
      let fecha_cita_texto = null;
      let hora_cita = null;

      if (formData.fecha_cita_bogota) {
        const dateObject = new Date(formData.fecha_cita_bogota);
        fecha_cita_texto = new Intl.DateTimeFormat('es-CO', {
          weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Bogota'
        }).format(dateObject);
        hora_cita = new Intl.DateTimeFormat('en-US', {
          hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'America/Bogota'
        }).format(dateObject);
      }

      // Preparar el payload limpio con nombres autoritativos verificados
      const payload = {
        ...formData,
        solicitante_nombre: finalSolicitanteNombre || formData.solicitante_nombre,
        interesado_nombre: finalInteresadoNombre || formData.interesado_nombre,
        fecha_cita_texto,
        hora_cita,
        cantidad_personas: parseInt(formData.cantidad_personas, 10) || null,
        // Acompañantes como array nativo — columna JSONB en Supabase
        acompanantes: formData.acompanantes.length > 0 ? formData.acompanantes : null,
      };
      delete payload.fecha_cita_bogota;
      delete payload.firma_digital_archivo;
      if (payload.solicitante_celular) payload.solicitante_celular = payload.solicitante_celular.replace('+', '');
      Object.keys(payload).forEach(key => { if (typeof payload[key] === 'string') payload[key] = payload[key].trim(); });

      // La Edge Function genera el ID, inserta en BD y envía notificaciones
      await submitSolicitud(payload, session);

      navigate('/gracias', { state: { formData } });

    } catch (error) {
      console.error('Error al enviar la solicitud:', error);
      setError(error.message || 'No se pudo completar la solicitud. Revisa tu conexión o inténtalo más tarde.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isPassport = formData.solicitante_tipo_documento === 'Pasaporte';
  const isCompanyDoc = formData.solicitante_tipo_persona === 'Persona Jurídica' || formData.solicitante_tipo_documento === 'NIT' || formData.solicitante_tipo_documento === 'RUT';
  const isClientPassport = formData.interesado_tipo_documento === 'Pasaporte';
  const isClientCompanyDoc = formData.tipo_cliente === 'Empresa' || formData.interesado_tipo_documento === 'NIT' || formData.interesado_tipo_documento === 'RUT';

  const solicitanteNitBase = isCompanyDoc
    ? (formData.solicitante_numero_documento || '').split('-')[0].replace(/\D/g, '')
    : formData.solicitante_numero_documento;

  const handleSolicitanteDocChange = (e) => {
    const val = e.target.value;
    if (identityError) setIdentityError(null);
    if (identitySuccessMsg) setIdentitySuccessMsg(null);

    if (isCompanyDoc) {
      if (val.includes('-')) {
        const parts = val.split('-');
        const base = parts[0].replace(/\D/g, '');
        const dv = parts[1] ? parts[1].replace(/\D/g, '').slice(0, 1) : calcularDV(base);
        setSolicitanteDv(dv);
        setFormData(prev => ({ ...prev, solicitante_numero_documento: base ? `${base}-${dv}` : '' }));
      } else {
        const base = val.replace(/\D/g, '');
        const dv = solicitanteDv || calcularDV(base);
        setSolicitanteDv(dv);
        setFormData(prev => ({ ...prev, solicitante_numero_documento: base ? `${base}-${dv}` : '' }));
      }
    } else {
      handleChange(e);
    }
  };

  const handleSolicitanteDvChange = (e) => {
    const dv = e.target.value.replace(/\D/g, '').slice(0, 1);
    setSolicitanteDv(dv);
    const base = (formData.solicitante_numero_documento || '').split('-')[0].replace(/\D/g, '');
    setFormData(prev => ({ ...prev, solicitante_numero_documento: base ? `${base}-${dv}` : '' }));
  };

  const interesadoNitBase = isClientCompanyDoc
    ? (formData.interesado_documento || '').split('-')[0].replace(/\D/g, '')
    : formData.interesado_documento;

  const handleInteresadoDocChange = (e) => {
    const val = e.target.value;
    if (clientIdentityError) setClientIdentityError(null);
    if (clientIdentitySuccessMsg) setClientIdentitySuccessMsg(null);

    if (isClientCompanyDoc) {
      if (val.includes('-')) {
        const parts = val.split('-');
        const base = parts[0].replace(/\D/g, '');
        const dv = parts[1] ? parts[1].replace(/\D/g, '').slice(0, 1) : calcularDV(base);
        setInteresadoDv(dv);
        setFormData(prev => ({ ...prev, interesado_documento: base ? `${base}-${dv}` : '' }));
      } else {
        const base = val.replace(/\D/g, '');
        const dv = interesadoDv || calcularDV(base);
        setInteresadoDv(dv);
        setFormData(prev => ({ ...prev, interesado_documento: base ? `${base}-${dv}` : '' }));
      }
    } else {
      handleChange(e);
    }
  };

  const handleInteresadoDvChange = (e) => {
    const dv = e.target.value.replace(/\D/g, '').slice(0, 1);
    setInteresadoDv(dv);
    const base = (formData.interesado_documento || '').split('-')[0].replace(/\D/g, '');
    setFormData(prev => ({ ...prev, interesado_documento: base ? `${base}-${dv}` : '' }));
  };

  const showVisitDetails = formData.servicio_solicitado === 'Visitar inmueble';
  const showBusinessOption = formData.servicio_solicitado === 'Visitar inmueble' || formData.servicio_solicitado === 'Avalúo comercial';
  const showAgentSections = formData.solicitante_perfil === 'Agente' || formData.solicitante_perfil === 'Agencia / Inmobiliaria' || formData.solicitante_perfil === 'Bróker / Empresa';
  const tipoPersonaOptions = [{ value: 'Persona Natural', label: 'Persona Natural' }, { value: 'Persona Jurídica', label: 'Persona Jurídica' }];
  
  const perfilOptions = formData.solicitante_tipo_persona === 'Persona Natural'
    ? [{ value: 'Cliente directo', label: 'Cliente directo' }, { value: 'Agente', label: 'Agente independiente' }]
    : [{ value: 'Cliente directo (Empresa)', label: 'Empresa / Cliente directo' }, { value: 'Agencia / Inmobiliaria', label: 'Agencia / Inmobiliaria' }, { value: 'Bróker / Empresa', label: 'Bróker / Empresa' }, { value: 'Constructora', label: 'Constructora' }];
  
  const tipoDocumentoOptions = formData.solicitante_tipo_persona === 'Persona Natural' 
    ? [{ value: 'Cédula de ciudadanía', label: 'Cédula de ciudadanía' }, { value: 'Cédula de extranjería', label: 'Cédula de extranjería' }, { value: 'Pasaporte', label: 'Pasaporte' }] 
    : [{ value: 'NIT', label: 'NIT' }, { value: 'RUT', label: 'RUT' }, { value: 'Registro Mercantil', label: 'Registro Mercantil' }];

  const servicioOptions = [{ value: 'Visitar inmueble', label: 'Visitar inmueble' }, { value: 'Avalúo comercial', label: 'Avalúo comercial' }, { value: 'Préstamo sobre inmueble', label: 'Préstamo sobre inmueble' }, { value: 'Redacción de contrato', label: 'Redacción de contrato' }, { value: 'Marketing Digital con IA', label: 'Marketing Digital con IA' }, { value: 'Curso de IA', label: 'Curso de IA' }];
  const negocioOptions = [{ value: 'Venta', label: 'Venta' }, { value: 'Arriendo', label: 'Arriendo' }];
  const tipoClienteOptions = [{ value: 'Persona', label: 'Persona' }, { value: 'Empresa', label: 'Empresa' }];
  const tipoDocumentoClienteOptions = formData.tipo_cliente === 'Persona' ? [{ value: 'Cédula de ciudadanía', label: 'Cédula de ciudadanía' }, { value: 'Cédula de extranjería', label: 'Cédula de extranjería' }, { value: 'Pasaporte', label: 'Pasaporte' }] : [{ value: 'NIT', label: 'NIT' }, { value: 'RUT', label: 'RUT' }, { value: 'Registro Mercantil', label: 'Registro Mercantil' }];
  
  const labelPersonas = showAgentSections ? "¿Cuántas personas ingresarán además de ti y tu cliente?" : "¿Cuántas personas ingresarán contigo?";
  const cantidadPersonasOptions = showAgentSections
    ? [{ value: '0', label: 'Solo mi cliente y yo' }, { value: '1', label: '1 persona adicional' }, { value: '2', label: '2 personas adicionales' }, { value: '3', label: '3 personas adicionales' }, { value: '4', label: '4 personas adicionales' }, { value: '5', label: '5 personas adicionales' }]
    : [{ value: '0', label: 'Solo yo' }, { value: '1', label: '1 persona adicional' }, { value: '2', label: '2 personas adicionales' }, { value: '3', label: '3 personas adicionales' }, { value: '4', label: '4 personas adicionales' }, { value: '5', label: '5 personas adicionales' }];
  
  const parentescoOptions = [
    { value: 'Padre', label: 'Padre' }, { value: 'Madre', label: 'Madre' },
    { value: 'Novio', label: 'Novio' }, { value: 'Novia', label: 'Novia' },
    { value: 'Esposo', label: 'Esposo' }, { value: 'Esposa', label: 'Esposa' },
    { value: 'Hijo', label: 'Hijo' }, { value: 'Hija', label: 'Hija' },
    { value: 'Hermano', label: 'Hermano' }, { value: 'Hermana', label: 'Hermana' },
    { value: 'Amigo', label: 'Amigo' }, { value: 'Amiga', label: 'Amiga' },
    { value: 'Arquitecto', label: 'Arquitecto' }, { value: 'Arquitecta', label: 'Arquitecta' },
    { value: 'Perito avaluador', label: 'Perito avaluador' },
    { value: 'Otro', label: 'Otro (especifique)' }
  ];
  const radioError = !!formErrors.metodoFirma;
  const radioClasses = `mr-2 h-4 w-4 bg-transparent accent-esmeralda focus:ring-soft-gold rounded-full transition-colors duration-300 ${radioError ? 'border-red-500 ring-1 ring-red-500' : 'border-off-white/50'}`;

  const acompanantesBlock = (
    <div className="transition-all duration-500 ease-in-out mt-6 flex flex-col gap-6">
      <CustomSelect label={labelPersonas} name="cantidad_personas" value={formData.cantidad_personas} onChange={handleChange} options={cantidadPersonasOptions} placeholder="Selecciona una cantidad..." error={!!formErrors.cantidad_personas} />

      {/* Campos dinámicos de acompañantes */}
      {formData.acompanantes.length > 0 && (
        <div className="space-y-4">
          <p className="text-sm font-semibold section-legend-gold">
            👥 Datos de acompañantes adicionales (requeridos por seguridad)
          </p>
          {formData.acompanantes.map((acomp, i) => (
            <div key={i} className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl border border-soft-gold/20 bg-black/20">
              <div className="col-span-1 md:col-span-2">
                <p className="text-xs font-bold text-soft-gold/70 uppercase tracking-widest mb-3">Acompañante {i + 1}</p>
              </div>
              <FormInput
                label="Nombre Completo"
                id={`acomp_nombre_${i}`}
                name={`acomp_nombre_${i}`}
                type="text"
                placeholder="Ej: María García"
                required
                value={acomp.nombre}
                onChange={(e) => handleAcompananteChange(i, 'nombre', e.target.value.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, ''))}
                onBlur={() => {
                  if (acomp.nombre) {
                    const cleanA = acomp.nombre.trim();
                    if (cleanA.length >= 3) {
                      handleAcompananteChange(i, "nombre", formatTitleCase(cleanA));
                    }
                  }
                  if (acomp.documento && acomp.documento.length >= 5) {
                    handleVerifyAcompananteIdentity(i, acomp.nombre, acomp.documento);
                  }
                }}
                error={!!formErrors[`acomp_${i}_nombre`]}
              />
              <FormInput
                label="Número de Documento"
                id={`acomp_doc_${i}`}
                name={`acomp_doc_${i}`}
                type="tel"
                pattern="[0-9]*"
                placeholder="Ej: 1234567890"
                required
                maxLength="15"
                value={acomp.documento}
                onChange={(e) => handleAcompananteChange(i, 'documento', e.target.value.replace(/\D/g, ''))}
                onBlur={() => {
                  if (acomp.documento && acomp.documento.length >= 5) {
                    handleVerifyAcompananteIdentity(i, acomp.nombre, acomp.documento);
                  }
                }}
                error={!!formErrors[`acomp_${i}_documento`] || !!acompErrors[i]}
                errorAlert={acompErrors[i]}
                successBadge={acompSuccessMsg[i]}
                isValidating={validatingAcompIndex === i}
                hint={securityHint}
              />
              <CustomSelect
                label="Parentesco / Relación"
                name={`acomp_parentesco_${i}`}
                value={acomp.parentesco || ''}
                onChange={(e) => handleAcompananteChange(i, 'parentesco', e.target.value)}
                options={parentescoOptions}
                placeholder="Selecciona..."
                error={!!formErrors[`acomp_${i}_parentesco`]}
              />
              {acomp.parentesco === 'Otro' && (
                <FormInput
                  label="Especifique parentesco"
                  id={`acomp_otro_${i}`}
                  name={`acomp_otro_${i}`}
                  type="text"
                  placeholder="Ej: Tío, Primo..."
                  required
                  value={acomp.parentescoOtro || ''}
                  onChange={(e) => handleAcompananteChange(i, 'parentescoOtro', e.target.value)}
                  error={!!formErrors[`acomp_${i}_parentescoOtro`]}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <>
      <form noValidate onSubmit={handleSubmit}>
        <div className="text-center mb-8">
        <img src={logoUrl} alt="Logo oficial de Vecy" className="mx-auto h-20 w-20 mb-4 logo-glow-pulse" />
        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight mt-1 block">
          <span className="title-gold-gradient">Verificación de Identidad</span>
        </h2>
        <Link to="/" className="text-soft-gold text-sm hover:underline mt-2 inline-block opacity-70 hover:opacity-100 transition-opacity">← Volver a la portada</Link>
      </div>

      {!session ? (
        <div className="text-center mb-8 bg-black/20 p-6 rounded-xl border border-soft-gold/30 backdrop-blur-sm mx-auto max-w-2xl">
          <p className="text-soft-gold font-semibold mb-2 flex items-center justify-center gap-2">
            <span className="text-xl">⚠️</span> Atención
          </p>
          <p className="text-off-white/90 mb-6 text-base leading-relaxed">
            Por motivos de seguridad y para garantizar la veracidad de la información, <strong>es obligatorio iniciar sesión o registrarse</strong> para continuar con el formulario.
          </p>
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className="bg-soft-gold hover:bg-gold-bright text-volcanic-black font-bold py-3 px-10 rounded-lg transition-all duration-300 shadow-lg hover:shadow-luminous-gold transform hover:-translate-y-0.5 btn-pulse-gold"
          >
            INICIAR SESIÓN / REGISTRARSE
          </button>
        </div>
      ) : (
        <div className="text-center mb-8">
          <p className="text-off-white mb-2">Hola, <span className="font-bold text-soft-gold">{session.user.user_metadata.full_name || session.user.email}</span></p>
          <button
            type="button"
            onClick={async () => { await supabase.auth.signOut(); setSession(null); setConsentGiven(false); navigate(0); }}
            className="text-sm text-off-white/60 hover:text-soft-gold underline transition-colors"
          >
            (Cerrar Sesión / Cambiar cuenta)
          </button>
        </div>
      )}

      {/* Sección de Consentimiento */}
      {!consentGiven && (
        <fieldset
          className={`border-t-2 border-soft-gold pt-6 mb-10 transition-all duration-500 ${!session ? 'opacity-50 grayscale pointer-events-none' : 'opacity-100'}`}
        >
          <legend className="text-xl font-semibold section-legend-gold px-2 -ml-2">Consentimiento de Datos</legend>
          <p className="text-off-white/80 mt-2">Para continuar, es necesario tu consentimiento. Al hacer clic en "Sí, autorizo", confirmas que has leído y aceptas nuestra <Link to="/politica-privacidad" target="_blank" rel="noopener noreferrer" className="font-semibold text-soft-gold hover:underline">Política de Privacidad</Link> y nuestros <Link to="/terminos-y-condiciones" target="_blank" rel="noopener noreferrer" className="font-semibold text-soft-gold hover:underline">Términos y Condiciones</Link>.</p>
          <div className="mt-6 flex gap-4">
            <button type="button" onClick={handleConsent} disabled={!session} className="bg-esmeralda hover:bg-green-500 text-white font-bold py-2 px-6 rounded-lg transition-all duration-300 shadow-lg hover:shadow-2xl hover:shadow-green-500/50 disabled:cursor-not-allowed">Sí, autorizo</button>
            <button type="button" onClick={handleDecline} disabled={!session} className="bg-red-600 hover:bg-red-500 text-white font-bold py-2 px-6 rounded-lg transition-all duration-300 shadow-lg hover:shadow-2xl hover:shadow-red-500/50 disabled:cursor-not-allowed">NO</button>
          </div>
          {!session && <p className="text-soft-gold text-sm mt-4 font-semibold animate-pulse">🔒 Inicia sesión arriba para habilitar esta opción.</p>}
        </fieldset>
      )}
      <div className={`transition-opacity duration-700 ${consentGiven ? 'opacity-100' : 'opacity-0 h-0 overflow-hidden pointer-events-none'}`}>
        {consentGiven && (
          <>
            <fieldset className="border-t-2 border-soft-gold pt-6 mb-10"><legend className="text-xl font-semibold section-legend-gold px-2 -ml-2">1. Tus Datos</legend><div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
              <FormInput 
                onChange={handleChange} 
                onBlur={handleNameBlur}
                value={formData.solicitante_nombre} 
                label="Nombre Completo o Razón Social" 
                id="solicitante_nombre" 
                name="solicitante_nombre" 
                type="text" 
                placeholder="Ej: Juan Pérez o Constructora XYZ" 
                required 
                error={!!formErrors.solicitante_nombre} 
              />
              <CustomSelect label="Tipo de Persona" name="solicitante_tipo_persona" value={formData.solicitante_tipo_persona} onChange={handleChange} options={tipoPersonaOptions} placeholder="Selecciona..." error={!!formErrors.solicitante_tipo_persona} />
              <CustomSelect label="Perfil" name="solicitante_perfil" value={formData.solicitante_perfil} onChange={handleChange} options={perfilOptions} placeholder="Selecciona tu perfil..." error={!!formErrors.solicitante_perfil} />
              <FormInput onChange={handleChange} value={formData.solicitante_email} label="Correo Electrónico" id="solicitante_email" name="solicitante_email" type="email" placeholder="tucorreo@ejemplo.com" required error={!!formErrors.solicitante_email} />
              <FormInput onChange={handleChange} value={formData.solicitante_celular.replace(/^\+?57/, '').slice(0, 10)} label="Celular" id="solicitante_celular" name="solicitante_celular" type="tel" placeholder="3001234567" required adornment="+57" maxLength="10" pattern="[0-9]*" error={!!formErrors.solicitante_celular} />
              <CustomSelect label="Tipo de Documento" name="solicitante_tipo_documento" value={formData.solicitante_tipo_documento} onChange={handleChange} options={tipoDocumentoOptions} placeholder="Selecciona..." error={!!formErrors.solicitante_tipo_documento} />
              <FormInput 
                onChange={handleChange} 
                onBlur={handleDocBlur}
                value={formData.solicitante_numero_documento} 
                label={isCompanyDoc ? "Número de Identificación (NIT/RUT)" : "Número de Documento"} 
                id="solicitante_numero_documento" 
                name="solicitante_numero_documento" 
                type={isPassport || isCompanyDoc ? "text" : "tel"} 
                pattern={isPassport || isCompanyDoc ? ".*" : "[0-9]*"} 
                placeholder={isCompanyDoc ? "Ej: 900.123.456-7" : "Ej: 1234567890"} 
                required 
                maxLength="20" 
                error={!!formErrors.solicitante_numero_documento || !!identityError} 
                errorAlert={identityError}
                successBadge={identitySuccessMsg}
                isValidating={isValidatingDoc}
                hint={securityHint}
              />
              {formData.solicitante_tipo_persona === 'Persona Jurídica' && (
                <FormInput 
                  onChange={handleChange} 
                  value={formData.solicitante_representante_legal} 
                  label="Nombre del Representante Legal" 
                  id="solicitante_representante_legal" 
                  name="solicitante_representante_legal" 
                  type="text" 
                  placeholder="Ej: Juan Pérez" 
                  required 
                  error={!!formErrors.solicitante_representante_legal} 
                />
              )}
            </div></fieldset>
            <fieldset className="border-t-2 border-soft-gold pt-6 mb-10"><legend className="text-xl font-semibold section-legend-gold px-2 -ml-2">2. Detalles de la Solicitud</legend><div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
              <CustomSelect label="¿Qué servicio necesitas?" name="servicio_solicitado" value={formData.servicio_solicitado} onChange={handleChange} options={servicioOptions} placeholder="Selecciona un servicio..." error={!!formErrors.servicio_solicitado} />
              {showBusinessOption && (<CustomSelect label="Opción de Negocio" name="opcion_negocio" value={formData.opcion_negocio} onChange={handleChange} options={negocioOptions} placeholder="Selecciona..." error={!!formErrors.opcion_negocio} />)}
              {/* Banner de inmueble bloqueado (viene de Vecy Network) */}
              {isLockedByUrl ? (
                <div className="col-span-2 flex items-start gap-4 bg-soft-gold/10 border border-soft-gold/40 rounded-xl p-4">
                  <span className="text-2xl">🏠</span>
                  <div className="flex-1">
                    <p className="text-xs font-bold text-soft-gold/60 uppercase tracking-widest mb-1">Inmueble seleccionado</p>
                    <p className="text-off-white font-semibold text-base">{formData.nombre_inmueble}</p>
                    <p className="text-off-white/60 text-sm">Código: <span className="font-mono text-soft-gold">{formData.codigo_inmueble}</span></p>
                  </div>
                  <span className="text-soft-gold text-xl mt-1" title="Datos bloqueados">🔒</span>
                </div>
              ) : (
                <>
                  <FormInput value={formData.nombre_inmueble} onChange={handleChange} label="Nombre del Inmueble o Servicio" id="nombre_inmueble" name="nombre_inmueble" type="text" placeholder="Ej: Apartamento Premium Chapinero" required error={!!formErrors.nombre_inmueble} />
                  <FormInput value={formData.codigo_inmueble} onChange={handleChange} label="Código de Identificación" id="codigo_inmueble" name="codigo_inmueble" type="text" placeholder="Ej: ID-BOG-SB01" required error={!!formErrors.codigo_inmueble} />
                </>
              )}
            </div>
              {showVisitDetails && (
                <div className="transition-all duration-500 ease-in-out mt-6 flex flex-col gap-6">
                  <CustomDateTimePicker label="Fecha y Hora de la Visita" selected={formData.fecha_cita_bogota} onChange={handleDateChange} error={!!formErrors.fecha_cita_bogota} />
                  {!showAgentSections && acompanantesBlock}
                </div>
              )}</fieldset>
            {showAgentSections && (
              <>
                <fieldset className="border-t-2 border-soft-gold pt-6 mb-10">
                  <legend className="text-xl font-semibold section-legend-gold px-2 -ml-2">3. Presenta a tu Cliente</legend>
                  <div className="p-4 bg-black/10 rounded-lg mt-4 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <CustomSelect label="Tu cliente es:" name="tipo_cliente" value={formData.tipo_cliente} onChange={handleChange} options={tipoClienteOptions} placeholder="Selecciona..." error={!!formErrors.tipo_cliente} />
                    <FormInput 
                      value={formData.interesado_nombre} 
                      onChange={handleChange} 
                      onBlur={handleClientNameBlur}
                      label={formData.tipo_cliente === 'Persona' ? "Nombre completo del cliente" : "Razón Social de la Empresa"} 
                      id="interesado_nombre" 
                      name="interesado_nombre" 
                      type="text" 
                      placeholder="Nombre o Razón Social" 
                      error={!!formErrors.interesado_nombre} 
                    />
                    <CustomSelect label={formData.tipo_cliente === 'Persona' ? "Tipo de documento del cliente" : "Tipo de identidad empresarial"} name="interesado_tipo_documento" value={formData.interesado_tipo_documento} onChange={handleChange} options={tipoDocumentoClienteOptions} placeholder="Selecciona..." error={!!formErrors.interesado_tipo_documento} />
                    <FormInput 
                      value={formData.interesado_documento} 
                      onChange={handleChange} 
                      onBlur={handleClientDocBlur}
                      label={formData.tipo_cliente === 'Persona' ? "Número de documento del cliente" : "Número de NIT/Registro"} 
                      id="interesado_documento" 
                      name="interesado_documento" 
                      type={formData.tipo_cliente === 'Empresa' || (formData.tipo_cliente === 'Persona' && !isClientPassport) ? 'tel' : 'text'} 
                      pattern={formData.tipo_cliente === 'Empresa' || (formData.tipo_cliente === 'Persona' && !isClientPassport) ? '[0-9.-]*' : '.*'} 
                      placeholder={formData.tipo_cliente === 'Empresa' ? "Ej: 900.123.456-7" : "Ej: 1234567890"} 
                      maxLength="20" 
                      error={!!formErrors.interesado_documento || !!clientIdentityError} 
                      errorAlert={clientIdentityError}
                      successBadge={clientIdentitySuccessMsg}
                      isValidating={isValidatingClientDoc}
                      hint={securityHint}
                    />
                  </div>
                  {showVisitDetails && acompanantesBlock}
                </fieldset>

                <fieldset className={`border-t-2 pt-6 transition-colors duration-300 ${!!formErrors.metodoFirma || !!formErrors.firma_virtual_base64 || !!formErrors.firma_digital_archivo ? 'border-red-500' : 'border-soft-gold'}`}>
                  <legend className="text-xl font-semibold section-legend-gold px-2 -ml-2">
                    4. Firma del Agente / Intermediario
                  </legend>
                  <div className="mt-4">
                    <label className={`block text-sm font-medium transition-colors duration-300 ${!!formErrors.metodoFirma ? 'text-red-400' : 'text-off-white/80'}`}>
                      {formData.solicitante_tipo_persona === 'Persona Jurídica' ? 'Firma del Representante Legal (Agente):' : 'Elige tu método de firma:'}
                    </label>
                    <div className="mt-2 flex gap-6">
                      <label className={`flex items-center transition-colors duration-300 ${!!formErrors.metodoFirma ? 'text-red-400' : 'text-off-white/80'}`}><input type="radio" name="metodoFirma" value="virtual" checked={formData.metodoFirma === 'virtual'} onChange={handleChange} className={radioClasses} /> Firma Virtual (Dibujar)</label>
                      <label className={`flex items-center transition-colors duration-300 ${!!formErrors.metodoFirma ? 'text-red-400' : 'text-off-white/80'}`}><input type="radio" name="metodoFirma" value="digital" checked={formData.metodoFirma === 'digital'} onChange={handleChange} className={radioClasses} /> Firma Digital (Subir archivo)</label>
                    </div>
                    {formData.metodoFirma === 'virtual' && (
                      <div className="mt-4">
                        <label className={`block text-sm font-medium mb-2 transition-colors duration-300 ${!!formErrors.firma_virtual_base64 ? 'text-red-400' : 'text-off-white/80'}`}>
                          Por favor, firma en el siguiente recuadro:
                        </label>
                        <React.Suspense fallback={<div className="h-48 w-full bg-gray-100 rounded-lg flex items-center justify-center text-gray-400">Cargando pad de firma...</div>}>
                          <SignaturePadComponent onSignatureChange={handleSignatureChange} />
                        </React.Suspense>
                      </div>
                    )}
                    {formData.metodoFirma === 'digital' && (
                      <div className="mt-4">
                        <label htmlFor="firma_digital_upload" className={`block text-sm font-medium mb-2 transition-colors duration-300 ${!!formErrors.firma_digital_archivo ? 'text-red-400' : 'text-off-white/80'}`}>
                          Sube el archivo de tu firma (PNG, JPG):
                        </label>
                        <input type="file" id="firma_digital_upload" name="firma_digital_archivo" onChange={handleFileChange} accept=".png,.jpg,.jpeg" className={`w-full text-sm text-off-white/80 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-soft-gold/20 file:text-soft-gold hover:file:bg-soft-gold/30 ${!!formErrors.firma_digital_archivo ? 'ring-2 ring-red-500 rounded-lg p-2' : ''}`} />
                      </div>
                    )}
                  </div>
                </fieldset>
              </>
            )}

            <AuthorizationCheckbox formData={formData} handleChange={handleChange} isAgentView={showAgentSections} error={!!formErrors.autorizacion} />
            <div className="mt-8">
              <button 
                type="submit" 
                disabled={isSubmitting || isValidatingDoc || isValidatingClientDoc || validatingAcompIndex !== null || !!identityError || (showAgentSections && !!clientIdentityError) || Object.values(acompErrors).some(Boolean)} 
                className={`w-full font-bold py-4 px-4 rounded-lg transition-all duration-300 shadow-lg flex items-center justify-center disabled:cursor-not-allowed ${
                  (identityError || (showAgentSections && clientIdentityError) || Object.values(acompErrors).some(Boolean))
                    ? 'bg-red-950/80 border-2 border-red-500/70 text-red-300 cursor-not-allowed shadow-[0_0_20px_rgba(239,68,68,0.3)]' 
                    : 'bg-soft-gold hover:bg-gold-bright text-volcanic-black hover:shadow-luminous-gold disabled:opacity-50 btn-pulse-gold'
                }`}
              >
                {isSubmitting ? (
                  <span className="flex items-center justify-center"><Spinner /> Enviando...</span>
                ) : (isValidatingDoc || isValidatingClientDoc || validatingAcompIndex !== null) ? (
                  <span className="flex items-center justify-center"><Spinner /> Validando autenticidad en tiempo real...</span>
                ) : (identityError || (showAgentSections && clientIdentityError) || Object.values(acompErrors).some(Boolean)) ? (
                  '⚠️ Bloqueado: Corrige el documento para agendar'
                ) : (
                  'Enviar Solicitud'
                )}
              </button>
            </div>
            {error && (<div className="mt-4 text-center text-red-400 bg-red-900/50 p-3 rounded-lg">{error}</div>)}
          </>
        )}
      </div>
    </form>
      <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} />
    </>
  );
}

export default AgendaForm;