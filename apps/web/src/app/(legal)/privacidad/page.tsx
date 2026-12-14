import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Aviso de privacidad" };

/**
 * Aviso de privacidad integral (LFPDPPP). Sigue la «Información obligatoria que
 * debe tener su aviso de privacidad» y la Guía para el Aviso de Privacidad, y
 * describe lo que la app hace realmente (docs/DISENO_BD.md, docs/SEGURIDAD.md).
 */
export default function PrivacyPage() {
  return (
    <>
      <h1>Aviso de privacidad integral</h1>
      <p>
        Versión {LEGAL.version}, actualizada el {LEGAL.updated}. Este aviso cumple con la Ley Federal de Protección de Datos Personales en Posesión de los Particulares
        (LFPDPPP) y su Reglamento.
      </p>

      <h2>1. Identidad y contacto del responsable</h2>
      <ul>
        <li>
          <strong>Responsable:</strong> {LEGAL.responsible}.
        </li>
        <li>
          <strong>Domicilio de contacto:</strong> {LEGAL.address}.
        </li>
        <li>
          <strong>Canal de privacidad:</strong> {LEGAL.privacyEmail}, destinado exclusivamente a dudas y solicitudes sobre tus datos personales.
        </li>
      </ul>

      <h2>2. Datos personales que recabamos</h2>
      <ul>
        <li>
          <strong>Datos de cuenta:</strong> nombre, correo electrónico, nombre de usuario y contraseña. La contraseña se guarda cifrada mediante un algoritmo de hash y nunca
          en texto claro. Si entras con Google, recibimos tu nombre, correo y foto de perfil.
        </li>
        <li>
          <strong>Datos de perfil (opcionales):</strong> foto, portada, biografía, ubicación, géneros favoritos, color del perfil, tu Space y tu estado.
        </li>
        <li>
          <strong>Datos de uso:</strong> lo que publicas (canción, foto, texto, hashtags, menciones, visibilidad), a quién sigues, tus «me gusta», guardados, nuevos
          descubrimientos, reproducciones y las publicaciones que ya viste en «Para ti».
        </li>
        <li>
          <strong>Datos técnicos y de navegación:</strong> dirección IP, tipo de navegador y sistema operativo, la cookie de sesión y registros de acceso (logs) sin el
          contenido de tus publicaciones.
        </li>
        <li>
          <strong>Datos de consentimiento:</strong> fecha, hora, dirección IP (cifrada) y versión de este aviso cada vez que aceptas o retiras un consentimiento.
        </li>
        <li>
          <strong>Datos de pago:</strong> Sonora es gratuita y no recaba datos bancarios ni de tarjetas.
        </li>
        <li>
          <strong>Datos sensibles:</strong> no los pedimos. Te pedimos no incluir en tus publicaciones datos sobre tu salud, origen étnico, creencias, opiniones políticas o
          vida sexual.
        </li>
      </ul>

      <h2>3. Finalidades del tratamiento</h2>
      <p>
        <strong>Finalidades primarias</strong> (necesarias para el servicio):
      </p>
      <ul>
        <li>Registrarte, autenticarte y verificar tu correo.</li>
        <li>Mostrar tu perfil y tus publicaciones a quien tú elijas.</li>
        <li>Ordenar los muros y recomendarte música y personas («Para ti», «Personas que quizá conozcas»), salvo que te opongas.</li>
        <li>Enviarte correos necesarios: verificación, bienvenida, recuperación de contraseña y avisos de seguridad.</li>
        <li>Dar soporte técnico, resolver fallas, moderar reportes y proteger la seguridad del sistema (límites contra abusos y registros de seguridad).</li>
      </ul>
      <p>
        <strong>Finalidades secundarias</strong> (opcionales, no son necesarias para el servicio):
      </p>
      <ul>
        <li>Enviarte por correo novedades de Sonora.</li>
      </ul>
      <p>
        <strong>Cómo negarte a las finalidades secundarias:</strong> la casilla de novedades aparece desmarcada al registrarte y solo se activa si la marcas. Puedes
        desactivarla cuando quieras en <Link href="/settings#privacidad">Ajustes → Privacidad y tus datos</Link> o escribiendo a {LEGAL.privacyEmail}. Negarte no afecta al
        servicio.
      </p>

      <h2>4. Transferencias y encargados</h2>
      <p>
        No vendemos ni cedemos tus datos. Para operar, los siguientes proveedores tratan datos por cuenta nuestra como encargados, y solo para prestarnos su servicio:
      </p>
      <ul>
        <li>
          <strong>Infraestructura y almacenamiento:</strong> Vercel (web) y Railway (API, base de datos y almacenamiento privado de imágenes).
        </li>
        <li>
          <strong>Correo transaccional:</strong> el proveedor de correo que envía la verificación y los avisos de seguridad.
        </li>
        <li>
          <strong>Inicio de sesión:</strong> Google, solo si eliges entrar con Google.
        </li>
        <li>
          <strong>Música:</strong> Deezer y Apple (iTunes). Las vistas previas y las portadas se cargan desde sus servidores, que reciben tu dirección IP al reproducirlas.
        </li>
        <li>
          <strong>Comprobación de contraseñas filtradas:</strong> Have I Been Pwned recibe solo los 5 primeros caracteres de la huella de tu contraseña (nunca la contraseña
          ni tu correo).
        </li>
        <li>
          <strong>Analítica web:</strong> no usamos herramientas de analítica ni de publicidad.
        </li>
      </ul>
      <p>Solo compartiríamos datos con autoridades cuando una ley o una orden judicial lo exija.</p>

      <h2>5. Derechos ARCO y cómo ejercerlos</h2>
      <ul>
        <li>
          <strong>Acceso:</strong> saber qué datos tenemos de ti. Descárgalos en <Link href="/settings#privacidad">Ajustes → Descargar mis datos</Link> (archivo JSON).
        </li>
        <li>
          <strong>Rectificación:</strong> corregir datos inexactos o incompletos. La mayoría los editas en Ajustes; para el resto, haz una solicitud.
        </li>
        <li>
          <strong>Cancelación:</strong> eliminar tu cuenta y tus datos. Desde Ajustes → Borrar cuenta: desaparece al momento y se elimina por completo a los 30 días.
        </li>
        <li>
          <strong>Oposición:</strong> oponerte a un uso concreto. Por ejemplo, desactiva «Recomendaciones personalizadas» en Ajustes para que no usemos tu actividad para
          perfilarte.
        </li>
      </ul>
      <p>
        <strong>Procedimiento:</strong> envía tu solicitud desde <Link href="/settings#privacidad">Ajustes → Ejercer un derecho ARCO</Link> o escribe a {LEGAL.privacyEmail}{" "}
        indicando tu nombre, tu @usuario, el derecho que quieres ejercer y una descripción clara. Como requisito de identidad, la solicitud debe hacerse con la sesión iniciada
        o desde el correo registrado en tu cuenta; si no es posible, te pediremos una identificación oficial. Te responderemos en un plazo máximo de {LEGAL.arcoDays} días
        hábiles y, si procede, la haremos efectiva en los 15 días hábiles siguientes. En Ajustes puedes seguir el estado de tus solicitudes.
      </p>

      <h2>6. Revocación del consentimiento y límites de uso</h2>
      <p>
        Puedes revocar tu consentimiento en cualquier momento con una solicitud de tipo «Revocar mi consentimiento» o borrando tu cuenta. Para limitar el uso o la divulgación
        de tus datos tienes, además: perfil privado, visibilidad por publicación (todos, seguidores, un grupo o una lista de personas), oposición al perfilado y retirada de las
        finalidades secundarias.
      </p>

      <h2>7. Cookies y tecnologías de rastreo</h2>
      <ul>
        <li>
          <strong>Cookies estrictamente necesarias:</strong> usamos una única cookie de sesión (HttpOnly y Secure) para mantener tu inicio de sesión. Sin ella no es posible
          usar Sonora.
        </li>
        <li>
          <strong>Cookies analíticas o de terceros:</strong> no usamos. Los proveedores de música pueden usar sus propias tecnologías dentro de sus reproductores oficiales.
          Puedes bloquear o borrar cookies desde la configuración de privacidad de tu navegador (en Chrome, Firefox, Safari o Edge, en «Privacidad y seguridad»).
        </li>
      </ul>

      <h2>8. Medidas de seguridad</h2>
      <p>
        Aplicamos medidas técnicas y administrativas: cifrado en tránsito (HTTPS/TLS), contraseñas con hash, cifrado AES-256 en reposo de las direcciones IP de los
        consentimientos y de tus solicitudes ARCO, almacenamiento privado de imágenes con enlaces temporales, control de acceso por roles con verificación en dos pasos
        obligatoria para el equipo, reglas de privacidad aplicadas en la propia base de datos, registros de seguridad sin datos personales, límites contra abusos y copias de
        seguridad periódicas. Si ocurriera una vulneración que afecte de forma significativa tus derechos, te lo informaremos sin demora.
      </p>

      <h2>9. Menores de edad</h2>
      <p>
        Sonora es solo para personas de {LEGAL.minAge} años o más y no recaba a sabiendas datos de menores. Al registrarte confirmas tu mayoría de edad. Si detectamos la cuenta
        de un menor, la eliminaremos junto con sus datos.
      </p>

      <h2>10. Conservación</h2>
      <ul>
        <li>Detalle de reproducciones: 90 días (después solo queda el total por publicación).</li>
        <li>Publicaciones vistas en «Para ti»: 30 días.</li>
        <li>Publicaciones borradas: 30 días en la papelera.</li>
        <li>Cuenta borrada: 30 días para recuperarla; después se eliminan tus datos y tu actividad, incluidos tus consentimientos y solicitudes.</li>
        <li>Registros sin verificar: 24 horas. Estados: 24 horas.</li>
      </ul>

      <h2>11. Cambios a este aviso</h2>
      <p>
        Si cambiamos este aviso, lo publicaremos en esta página con su nueva versión y te lo avisaremos dentro de la app: no podrás seguir usando Sonora hasta aceptar la
        versión nueva. Si el cambio es importante, también te escribiremos por correo.
      </p>

      <h2>12. Autoridad</h2>
      <p>
        Si consideras que tu derecho a la protección de datos personales ha sido vulnerado, puedes acudir a la autoridad garante en materia de protección de datos personales
        en posesión de los particulares (la Secretaría Anticorrupción y Buen Gobierno, conforme a la LFPDPPP vigente).
      </p>
    </>
  );
}
