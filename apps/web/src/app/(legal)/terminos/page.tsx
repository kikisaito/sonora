import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Términos y condiciones" };

/**
 * Términos y condiciones con descargo de responsabilidad. Sigue la
 * «Información requerida para los Términos y Condiciones con Descargo de
 * Responsabilidad» adaptada a una red social de música.
 */
export default function TermsPage() {
  return (
    <>
      <h1>Términos y condiciones de uso</h1>
      <p>
        Versión {LEGAL.version}, actualizada el {LEGAL.updated}. Sonora es un servicio operado por {LEGAL.responsible} («nosotros»). Al crear una cuenta y marcar la casilla de aceptación, aceptas estos términos y el{" "}
        <Link href="/privacidad">Aviso de privacidad</Link>.
      </p>

      <h2>1. Qué es Sonora y descargo de responsabilidad</h2>
      <ul>
        <li>
          Sonora es una red social para descubrir música: las personas comparten una canción con una foto y un texto. La música son fragmentos de vista previa (unos 30
          segundos) servidos por Deezer y Apple (iTunes). Sonora no aloja ni distribuye canciones completas.
        </li>
        <li>
          <strong>Sin asesoría profesional:</strong> el contenido que publican las personas (descripciones, datos sobre canciones o artistas) es suyo y solo informativo.
          Sonora no garantiza que sea exacto ni presta asesoría de ningún tipo.
        </li>
        <li>
          <strong>Sin garantía de actualización:</strong> los datos del catálogo (títulos, artistas, géneros, disponibilidad de las vistas previas) dependen de los proveedores y
          pueden cambiar o dejar de estar disponibles sin aviso.
        </li>
        <li>
          <strong>Exclusión de responsabilidad por decisiones:</strong> no somos responsables de sanciones, controversias o pérdidas derivadas del uso o la interpretación que
          hagas del contenido publicado por otras personas.
        </li>
      </ul>

      <h2>2. Licencia de uso del servicio</h2>
      <ul>
        <li>
          Te otorgamos una licencia limitada, no exclusiva, revocable e intransferible para usar el servicio de Sonora disponible en este sitio con fines personales y no
          comerciales.
        </li>
        <li>
          <strong>Queda prohibido en el servicio:</strong> hacer scraping o extracción masiva de contenido, perfiles o del catálogo; usar bots o automatizaciones para
          publicar, seguir, reproducir o reaccionar de forma masiva; intentar sobrecargar, interrumpir o vulnerar el servicio o acceder a cuentas o datos ajenos; revender o
          comercializar el acceso al servicio; y usar Sonora para cualquier fin ilícito.
        </li>
        <li>
          <strong>Código fuente:</strong> el código de Sonora se publica bajo la licencia MIT, que permite usarlo, modificarlo y distribuirlo conservando el aviso de derechos
          de autor. Esa licencia cubre el código, no el uso de este servicio ni las cuentas y el contenido de sus usuarios, que se rigen por estos términos.
        </li>
      </ul>

      <h2>3. Propiedad intelectual</h2>
      <ul>
        <li>
          <strong>Plataforma:</strong> el código fuente se distribuye bajo la licencia MIT. El nombre «Sonora», el logotipo y la identidad visual no forman parte de esa
          licencia y están protegidos por la Ley Federal del Derecho de Autor y la Ley Federal de Protección a la Propiedad Industrial: no pueden usarse para identificar
          otro servicio sin autorización.
        </li>
        <li>
          <strong>Música de terceros:</strong> las vistas previas, portadas y datos de canciones pertenecen a sus titulares y se muestran según las condiciones de Deezer y
          Apple, con su atribución y un enlace para escuchar la canción completa en su servicio.
        </li>
        <li>
          <strong>Otros contenidos de terceros:</strong> los GIF vienen de GIPHY y se muestran según sus condiciones; los fragmentos de letras proceden de LRCLIB y pertenecen a
          sus autores y editoras, se muestran solo en la parte del fragmento de cada publicación y con su atribución; las tipografías se usan con licencias libres (SIL Open
          Font License o Apache 2.0).
        </li>
        <li>
          <strong>Tu contenido:</strong> sigues siendo titular de tus fotos y textos. Nos das una licencia gratuita, no exclusiva y limitada a mostrarlos dentro de Sonora a
          las personas que elijas con la visibilidad de cada publicación; termina cuando los borras. Solo sube contenido propio o que tengas derecho a usar.
        </li>
      </ul>

      <h3>3.1 Avisos por derechos de autor (aviso, retirada y contraaviso)</h3>
      <ul>
        <li>
          Si eres titular de derechos (o su representante) y crees que algo en Sonora infringe tu obra, escríbenos a <a href={`mailto:${LEGAL.supportEmail}`}>{LEGAL.supportEmail}</a>{" "}
          con el asunto «Derechos de autor», o usa «Reportar» con el motivo «Derechos de autor». Indica: tu nombre y datos de contacto, la obra protegida, el enlace exacto al
          contenido, y una declaración de que actúas de buena fe y de que la información es verdadera.
        </li>
        <li>
          Retiraremos o bloquearemos el contenido de forma expedita al recibir un aviso completo y lo comunicaremos a quien lo publicó. Esa persona puede enviar un contraaviso
          al mismo correo explicando por qué tiene derecho a usarlo; si procede, el contenido podrá restablecerse conforme a la Ley Federal del Derecho de Autor.
        </li>
        <li>Las cuentas que infrinjan derechos de autor de forma reiterada podrán ser suspendidas.</li>
      </ul>

      <h2>4. Garantía del sistema y limitación de responsabilidad</h2>
      <ul>
        <li>Sonora se ofrece «tal cual» (AS IS) y según disponibilidad, sin garantía de funcionamiento ininterrumpido ni libre de errores (bugs).</li>
        <li>
          En la medida que permita la ley, no somos responsables de daños indirectos, pérdida de datos, fallos de tus dispositivos o incompatibilidades con tu sistema operativo
          o navegador. Te recomendamos descargar periódicamente una copia de tus datos desde Ajustes.
        </li>
      </ul>

      <h2>5. Registro y cuentas</h2>
      <ul>
        <li>
          <strong>Elegibilidad:</strong> debes tener {LEGAL.minAge} años o más. Al registrarte lo confirmas. Sonora no está dirigida a menores de edad.
        </li>
        <li>
          <strong>Credenciales:</strong> eres responsable de custodiar tu contraseña y tus códigos de verificación, y de la actividad hecha con tu cuenta. Te recomendamos
          activar la verificación en dos pasos o una passkey. Sonora nunca te pedirá tu contraseña por correo.
        </li>
        <li>Tu @usuario no puede suplantar a otra persona, artista o marca.</li>
        <li>Puedes borrar tu cuenta en cualquier momento desde Ajustes: tendrás 30 días para recuperarla y después se elimina para siempre.</li>
      </ul>

      <h2>6. Contenido, moderación y uso aceptable</h2>
      <ul>
        <li>No publiques contenido ilegal, de odio, acoso, violento o sexual explícito, spam, ni datos personales de otras personas.</li>
        <li>
          Puedes reportar publicaciones y perfiles. El equipo puede ocultar o borrar contenido y suspender cuentas que incumplan estos términos; cada acción queda registrada en
          un registro de auditoría. El equipo solo ve contenido no público cuando ha sido reportado.
        </li>
      </ul>

      <h2>7. Privacidad y datos personales</h2>
      <p>
        Tratamos tus datos conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP). Recabamos tu correo, tu perfil y tu actividad
        (publicaciones, seguidores, «me gusta», reproducciones) y los usamos estrictamente para el funcionamiento de la app y, si no te opones, para recomendarte música. Los
        detalles, las transferencias y tus derechos ARCO están en el <Link href="/privacidad">Aviso de privacidad</Link>.
      </p>

      <h2>8. Jurisdicción y ley aplicable</h2>
      <p>
        Estos términos se rigen por las leyes de los Estados Unidos Mexicanos. Antes de cualquier acción legal intentaremos resolver la controversia de buena fe, escribiendo a{" "}
        {LEGAL.supportEmail}, y podremos acudir a mediación. Si no hay acuerdo, las partes se someten a los tribunales competentes de {LEGAL.jurisdiction}, renunciando a
        cualquier otro fuero que pudiera corresponderles.
      </p>

      <h2>9. Modificaciones</h2>
      <p>
        Podemos modificar estos términos en cualquier momento. Te lo notificaremos dentro de la app (tendrás que aceptar la versión nueva para seguir usando Sonora) y, si el
        cambio es importante, por correo electrónico. La versión vigente siempre está en esta página.
      </p>

      <h2>10. Contacto</h2>
      <p>
        Dudas sobre estos términos: {LEGAL.supportEmail}. Dudas sobre tus datos: {LEGAL.privacyEmail}.
      </p>
    </>
  );
}
