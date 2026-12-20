import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Aviso de privacidad" };

/**
 * Aviso de privacidad integral conforme a la Ley Federal de Protección de Datos
 * Personales en Posesión de los Particulares (LFPDPPP, DOF 20/03/2025).
 * Texto final: docs/AVISO_DE_PRIVACIDAD.md. Debe describir lo que la app hace
 * realmente (docs/DISENO_BD.md, docs/SEGURIDAD.md).
 */
export default function PrivacyPage() {
  const L = LEGAL;
  return (
    <>
      <h1>Aviso de privacidad integral</h1>
      <p>
        Versión {L.version}. Última actualización: {L.updated}.
      </p>
      <p>
        En cumplimiento de la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (la «Ley») y demás disposiciones aplicables, se emite el presente
        aviso de privacidad para informarte cómo se tratan tus datos personales cuando usas Sonora (la «Plataforma»), red social para descubrir y compartir música.
      </p>

      <h2>1. Identidad y domicilio del responsable</h2>
      <p>
        El responsable del tratamiento de tus datos personales es <strong>{L.responsible}</strong>, persona física, titular y desarrollador de Sonora (el «Responsable»), con
        domicilio para oír y recibir notificaciones en {L.address}.
      </p>
      <p>
        Para cualquier asunto relacionado con tus datos personales, el medio de contacto es el correo electrónico <strong>{L.privacyEmail}</strong>, destinado exclusivamente a
        la atención de dudas y solicitudes sobre privacidad.
      </p>

      <h2>2. Datos personales que se tratan</h2>
      <p>Para las finalidades de este aviso se tratan las siguientes categorías de datos personales:</p>
      <ul>
        <li>
          <strong>Identificación y contacto:</strong> nombre, correo electrónico y nombre de usuario. Si eliges iniciar sesión con Google, también tu nombre, correo y foto de
          perfil de esa cuenta.
        </li>
        <li>
          <strong>Autenticación:</strong> contraseña, que se almacena únicamente como valor cifrado mediante una función hash y nunca en texto legible; y, si los activas,
          los datos de verificación en dos pasos y de llaves de acceso (passkeys), almacenados cifrados.
        </li>
        <li>
          <strong>Perfil (opcionales):</strong> foto, portada, biografía, ubicación declarada, géneros musicales favoritos, color del perfil, contenido de tu Space y tu estado.
        </li>
        <li>
          <strong>Contenido y actividad:</strong> publicaciones (canción, fotografía, vídeo o GIF elegido, texto, etiquetas, menciones y visibilidad elegida), comentarios (texto o GIF), seguidores y
          seguidos, grupos de audiencia, «me gusta», guardados, reposts (publicaciones de otras personas que compartes en tu perfil), descubrimientos, reproducciones, publicaciones mostradas y notificaciones.
        </li>
        <li>
          <strong>Datos técnicos:</strong> dirección IP, tipo de navegador y sistema operativo, identificadores de sesión y registros de acceso y de seguridad.
        </li>
        <li>
          <strong>Datos de consentimiento:</strong> fecha, hora, dirección IP (almacenada cifrada), navegador y versión de este aviso cada vez que otorgas o retiras un
          consentimiento.
        </li>
      </ul>
      <p>
        <strong>Datos personales sensibles.</strong> El Responsable no solicita ni trata datos personales sensibles (origen racial o étnico, estado de salud, información
        genética, creencias religiosas, filosóficas y morales, opiniones políticas o preferencia sexual). Te pedimos no incluirlos en tus publicaciones ni en tu perfil.
      </p>
      <p>
        <strong>Datos patrimoniales o financieros.</strong> Sonora es gratuita y no recaba datos bancarios, de tarjetas ni de otro tipo patrimonial o financiero.
      </p>

      <h2>3. Finalidades del tratamiento</h2>
      <p>
        <strong>Finalidades primarias</strong>, necesarias para la relación que tienes con la Plataforma:
      </p>
      <ul>
        <li>Crear y administrar tu cuenta, verificar tu correo e identificarte al iniciar sesión.</li>
        <li>Publicar tu contenido y tus comentarios y mostrarlos a las personas que elijas mediante la configuración de privacidad y visibilidad.</li>
        <li>
          Notificarte la actividad relacionada con tu cuenta. Cuando sigues a alguien, das «me gusta», guardas, compartes en tu perfil, comentas o respondes un comentario, o mencionas a alguien,
          la persona correspondiente recibe una notificación con tu nombre de usuario.
        </li>
        <li>
          Mostrar insignias en tu perfil: las de rol del equipo, las que otorga el Responsable y las que se calculan a partir de cómo personalizas tu perfil y de tu
          actividad (por ejemplo, haber publicado diez canciones). En un perfil privado, quien no te sigue solo ve las de rol y las otorgadas.
        </li>
        <li>Ordenar los muros y generar recomendaciones de música y de personas a partir de tus gustos y tu actividad, salvo que te opongas (apartado 6).</li>
        <li>Enviarte comunicaciones necesarias: verificación de correo, bienvenida, restablecimiento de contraseña y avisos de seguridad o de cambios a este aviso.</li>
        <li>Atender reportes de contenido, moderar la Plataforma, prevenir fraudes y abusos y garantizar la seguridad del servicio.</li>
        <li>
          Elaborar estadísticas internas del uso del servicio (número de cuentas, altas y publicaciones por día, canciones más compartidas en publicaciones públicas). Solo el
          Responsable las consulta, con verificación en dos pasos; contienen conteos y, de cada cuenta, únicamente su nombre, su nombre de usuario y la fecha de alta, nunca
          su correo, su dirección IP ni contenido privado.
        </li>
        <li>Atender tus solicitudes de derechos ARCO y conservar la evidencia de tus consentimientos.</li>
        <li>Cumplir obligaciones legales y requerimientos de autoridades competentes.</li>
      </ul>
      <p>
        <strong>Finalidades secundarias</strong>, que no son necesarias para el servicio pero permiten mejorarlo:
      </p>
      <ul>
        <li>Enviarte por correo novedades sobre Sonora.</li>
      </ul>
      <p>
        <strong>Negativa para finalidades secundarias.</strong> La finalidad secundaria solo se lleva a cabo si la autorizas expresamente marcando la casilla correspondiente,
        que se presenta desmarcada. Puedes retirar tu autorización en cualquier momento desde <Link href="/settings#privacidad">Ajustes → Privacidad y tus datos</Link> o
        escribiendo a {L.privacyEmail}. Tu negativa no será motivo para negarte el servicio.
      </p>

      <h2>4. Consentimiento</h2>
      <p>
        Al crear tu cuenta otorgas tu consentimiento expreso para el tratamiento de tus datos conforme a este aviso, mediante casillas independientes y no premarcadas para (i)
        aceptar este aviso y los Términos y condiciones, (ii) declarar que eres mayor de edad y (iii) autorizar, si así lo deseas, la finalidad secundaria. Cada
        consentimiento queda registrado con su fecha, hora, dirección IP, navegador y versión del aviso, como evidencia ante cualquier aclaración.
      </p>

      <h2>5. Remisiones y transferencias</h2>
      <p>
        Tus datos se comunican a los siguientes proveedores, que actúan como <strong>encargados</strong> y los tratan exclusivamente por cuenta del Responsable y para prestar su
        servicio. Estas remisiones no requieren tu consentimiento conforme a la Ley:
      </p>
      <ul>
        <li>Vercel Inc. (alojamiento de la aplicación web) y Railway Corporation (servidores de la aplicación, base de datos y almacenamiento privado de imágenes).</li>
        <li>Resend (envío de correos transaccionales).</li>
        <li>Have I Been Pwned (comprobación de contraseñas filtradas: solo recibe los cinco primeros caracteres del hash de la contraseña, nunca la contraseña ni tu correo).</li>
      </ul>
      <p>
        Algunos de estos proveedores se encuentran fuera de México; el Responsable procura que ofrezcan medidas de protección equivalentes a las exigidas por la Ley.
      </p>
      <p>
        <strong>Servicios que eliges usar.</strong> Si inicias sesión con Google, Google recibe la solicitud de acceso conforme a su propia política de privacidad. Las vistas
        previas y portadas de canciones se cargan desde los servidores de Deezer y Apple (iTunes), que reciben la dirección IP de tu dispositivo al reproducirlas. Si
        buscas un GIF, el texto que escribes se envía a GIPHY desde los servidores de Sonora, sin tu nombre, correo ni ningún dato que te identifique; los GIF se cargan
        desde los servidores de GIPHY, que reciben la dirección IP de tu dispositivo al mostrarlos, conforme a su propia política de privacidad.
      </p>
      <p>
        <strong>Transferencias.</strong> El Responsable no vende, renta ni transfiere tus datos personales a terceros. Solo podrán comunicarse a autoridades cuando lo exija una
        ley o una resolución de autoridad competente, supuestos en los que no se requiere tu consentimiento.
      </p>

      <h2>6. Derechos ARCO y medios para ejercerlos</h2>
      <p>Como titular de los datos tienes derecho a:</p>
      <ul>
        <li>
          <strong>Acceso:</strong> conocer qué datos personales tenemos y cómo los tratamos. Puedes descargar una copia en formato electrónico desde{" "}
          <Link href="/settings#privacidad">Ajustes → Descargar mis datos</Link>.
        </li>
        <li>
          <strong>Rectificación:</strong> corregir tus datos cuando sean inexactos o incompletos. La mayoría puedes editarlos directamente en Ajustes.
        </li>
        <li>
          <strong>Cancelación:</strong> solicitar la supresión de tus datos. Desde Ajustes → Borrar cuenta, tu cuenta deja de ser visible de inmediato y se elimina en forma
          definitiva a los 30 días naturales, junto con tu actividad.
        </li>
        <li>
          <strong>Oposición:</strong> oponerte al tratamiento para fines específicos. Por ejemplo, al desactivar «Recomendaciones personalizadas» en Ajustes, tu actividad
          deja de usarse para perfilarte y se eliminan los cálculos realizados sobre ti.
        </li>
      </ul>
      <p>
        <strong>Procedimiento.</strong> Presenta tu solicitud desde <Link href="/settings#privacidad">Ajustes → Ejercer un derecho ARCO</Link> o por correo a {L.privacyEmail},
        indicando: (i) tu nombre y tu nombre de usuario; (ii) el derecho que deseas ejercer; (iii) la descripción clara de los datos y de lo que solicitas; y (iv) cualquier
        documento que facilite la localización de tus datos. Tu identidad se acredita con la sesión iniciada en tu cuenta o enviando la solicitud desde el correo registrado; si
        ninguna de estas vías es posible, podremos solicitarte una identificación oficial vigente. Si actúas mediante representante, deberá acreditar su representación.
      </p>
      <p>
        El Responsable te comunicará su determinación en un plazo máximo de <strong>{L.arcoDays} días hábiles</strong> contados desde la recepción de la solicitud y, si
        resulta procedente, la hará efectiva dentro de los <strong>{L.arcoEffectiveDays} días hábiles</strong> siguientes. Estos plazos podrán ampliarse una sola vez por un
        periodo igual cuando lo justifiquen las circunstancias, informándotelo. El ejercicio de los derechos ARCO es gratuito. Puedes consultar el estado de tus solicitudes en
        Ajustes.
      </p>

      <h2>7. Revocación del consentimiento y limitación del uso o divulgación</h2>
      <p>
        Puedes revocar en cualquier momento el consentimiento otorgado, mediante una solicitud de tipo «Revocar mi consentimiento» por los medios del apartado 6. La revocación
        no tendrá efectos retroactivos y, si impide prestar el servicio, implicará la cancelación de tu cuenta. Para limitar el uso o la divulgación de tus datos dispones de:
        perfil privado, visibilidad por publicación (todos, seguidores, un grupo o una lista de personas), oposición al perfilado y retiro de la finalidad secundaria.
      </p>

      <h2>8. Uso de cookies y tecnologías similares</h2>
      <p>
        La Plataforma utiliza únicamente una cookie técnica estrictamente necesaria para mantener tu sesión iniciada; sin ella el servicio no puede funcionar. No se utilizan
        cookies de publicidad ni de analítica. Los reproductores oficiales de Deezer o Apple, cuando se muestran, pueden emplear sus propias tecnologías conforme a sus
        políticas. Puedes eliminar o bloquear las cookies desde la configuración de privacidad de tu navegador; si bloqueas la cookie de sesión no podrás iniciar sesión.
      </p>

      <h2>9. Medidas de seguridad</h2>
      <p>
        El Responsable ha implementado medidas de seguridad administrativas, técnicas y físicas para proteger tus datos contra daño, pérdida, alteración, destrucción o uso,
        acceso o tratamiento no autorizado, entre ellas: cifrado de las comunicaciones (HTTPS/TLS), contraseñas almacenadas con función hash, cifrado AES-256 de datos
        sensibles a la operación (direcciones IP de consentimientos y contenido de solicitudes ARCO), almacenamiento privado de imágenes con enlaces temporales, control de
        acceso basado en roles con verificación en dos pasos obligatoria para el personal autorizado, registros de seguridad sin datos personales y copias de seguridad
        periódicas. Si ocurriera una vulneración de seguridad que afecte de forma significativa tus derechos, se te informará sin dilación para que puedas tomar medidas.
      </p>

      <h2>10. Datos de menores de edad</h2>
      <p>
        Sonora está dirigida exclusivamente a personas mayores de {L.minAge} años. El Responsable no recaba de forma intencional datos de menores de edad; al registrarte
        declaras ser mayor de edad. Si detectamos que una cuenta pertenece a un menor, la cancelaremos y eliminaremos sus datos.
      </p>

      <h2>11. Conservación de los datos</h2>
      <p>Los datos se conservan solo durante el tiempo necesario para las finalidades descritas:</p>
      <ul>
        <li>Mientras tu cuenta esté activa, salvo los plazos siguientes.</li>
        <li>Detalle de reproducciones: 90 días; después solo se conserva el total por publicación.</li>
        <li>Publicaciones vistas en «Para ti»: 30 días. Notificaciones: 90 días. Estado del perfil: 24 horas.</li>
        <li>Publicaciones eliminadas: 30 días en la papelera.</li>
        <li>Cuentas eliminadas: 30 días para recuperarlas; después se suprimen sus datos, consentimientos y solicitudes.</li>
        <li>Registros sin verificar: 24 horas. Copias de seguridad: se eliminan conforme a su rotación periódica.</li>
      </ul>

      <h2>12. Cambios al aviso de privacidad</h2>
      <p>
        Este aviso puede modificarse por cambios legales, en el servicio o en nuestras prácticas. Cualquier cambio se publicará en esta página con su nueva versión y fecha y se
        te notificará dentro de la Plataforma, donde deberás aceptarlo para continuar usándola; cuando el cambio sea relevante, también se te informará por correo electrónico.
      </p>

      <h2>13. Autoridad competente</h2>
      <p>
        Si consideras que tu derecho a la protección de datos personales ha sido vulnerado, puedes acudir ante la Secretaría Anticorrupción y Buen Gobierno, autoridad
        garante en materia de protección de datos personales en posesión de los particulares conforme a la Ley.
      </p>
    </>
  );
}
