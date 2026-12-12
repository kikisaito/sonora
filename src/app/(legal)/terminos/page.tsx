import type { Metadata } from "next";

export const metadata: Metadata = { title: "Términos de uso" };

/** Versión 2026-12 (debe coincidir con TERMS_VERSION en src/server/modules/users/schemas.ts). */
export default function TermsPage() {
  return (
    <>
      <h1>Términos de uso</h1>
      <p>Versión 2026-12 · Última actualización: 12 de diciembre de 2026</p>

      <h2>1. Qué es Sonora</h2>
      <p>
        Sonora es una red social para descubrir música. Las personas comparten publicaciones con una canción, una foto y un texto. La música que se escucha en Sonora son
        fragmentos de vista previa (de unos 30 segundos) servidos por proveedores autorizados (Deezer y Apple/iTunes). Sonora no aloja ni distribuye canciones completas.
      </p>

      <h2>2. Tu cuenta</h2>
      <ul>
        <li>Debes tener al menos 16 años para crear una cuenta.</li>
        <li>Eres responsable de mantener segura tu contraseña. Puedes activar la verificación en dos pasos en Ajustes.</li>
        <li>Tu @usuario no puede suplantar a otra persona, artista o marca.</li>
        <li>Puedes borrar tu cuenta en cualquier momento desde Ajustes. Tendrás 30 días para recuperarla; después se elimina para siempre.</li>
      </ul>

      <h2>3. Lo que publicas</h2>
      <ul>
        <li>Sigues siendo dueño de tus fotos y textos. Nos das permiso para mostrarlos en Sonora a las personas que hayas elegido con la visibilidad de cada publicación.</li>
        <li>Solo subas fotos que sean tuyas o que tengas derecho a usar.</li>
        <li>No publiques contenido ilegal, de odio, acoso, violento o sexual explícito, spam, ni datos personales de otras personas.</li>
        <li>Puedes editar el texto y la visibilidad de tus publicaciones, o borrarlas (quedan 30 días en la papelera).</li>
      </ul>

      <h2>4. Moderación</h2>
      <p>
        Puedes reportar publicaciones y perfiles. El equipo de Sonora puede ocultar o borrar contenido y suspender cuentas que incumplan estos términos. Cada acción de moderación
        queda registrada. El equipo solo puede ver contenido no público cuando ha sido reportado.
      </p>

      <h2>5. Uso aceptable</h2>
      <ul>
        <li>No intentes acceder a cuentas o datos ajenos, ni saltarte la privacidad de otras personas.</li>
        <li>No uses bots, scraping ni automatizaciones para publicar, seguir o reproducir de forma masiva. Sonora limita la frecuencia de las acciones para proteger el servicio.</li>
        <li>No intentes sobrecargar, interrumpir o vulnerar el servicio.</li>
      </ul>

      <h2>6. Música de terceros</h2>
      <p>
        Las vistas previas, portadas y datos de canciones pertenecen a sus titulares y se muestran según las condiciones de Deezer y Apple. Sonora enlaza a esos servicios para
        escuchar la canción completa.
      </p>

      <h2>7. Cambios y disponibilidad</h2>
      <p>
        Sonora se ofrece «tal cual», sin garantía de disponibilidad continua. Si cambiamos estos términos de forma importante, te pediremos que los aceptes de nuevo al entrar.
      </p>

      <h2>8. Contacto</h2>
      <p>Para dudas sobre estos términos: soporte@kikisait0.me</p>
    </>
  );
}
