import type { Metadata } from "next";

export const metadata: Metadata = { title: "Política de privacidad" };

/** Refleja lo que la app hace realmente (docs/DISENO_BD.md y docs/SEGURIDAD.md). */
export default function PrivacyPage() {
  return (
    <>
      <h1>Política de privacidad</h1>
      <p>Versión 2026-12 · Última actualización: 12 de diciembre de 2026</p>

      <h2>1. Qué datos guardamos</h2>
      <ul>
        <li><strong>Cuenta:</strong> email, nombre, @usuario, contraseña (solo como huella cifrada, nunca en claro) o tu identificador de Google si entras con Google.</li>
        <li><strong>Perfil:</strong> foto, portada, biografía, ubicación, géneros favoritos y color de acento, si los añades.</li>
        <li><strong>Lo que publicas:</strong> canción elegida, foto, texto, hashtags, menciones y la visibilidad que elijas.</li>
        <li><strong>Actividad:</strong> a quién sigues, tus «me gusta», guardados y reproducciones (cuenta una por canción y día).</li>
        <li><strong>Seguridad:</strong> sesiones, la dirección IP de forma temporal para limitar abusos, y registros técnicos sin contenido de tus publicaciones.</li>
        <li><strong>Verificación en dos pasos:</strong> si la activas, su clave y tus códigos de respaldo se guardan cifrados.</li>
      </ul>

      <h2>2. Para qué los usamos</h2>
      <ul>
        <li>Darte el servicio: mostrar tu perfil y publicaciones a quien tú elijas.</li>
        <li>Recomendarte música y personas («Para ti», «Personas que quizá conozcas») a partir de tus géneros favoritos y tu actividad. Las recomendaciones nunca muestran contenido que no podrías ver.</li>
        <li>Proteger el servicio: verificar tu email, limitar abusos, moderar reportes.</li>
        <li>Enviarte correos necesarios: verificación, bienvenida y recuperación de contraseña. No enviamos publicidad.</li>
      </ul>

      <h2>3. Quién puede verlos</h2>
      <ul>
        <li>Tus publicaciones las ve quien elijas: todos, tus seguidores, un grupo (por ejemplo, Amigos cercanos) o una lista de personas.</li>
        <li>Si tu perfil es privado, solo tus seguidores aprobados ven tus publicaciones, y nunca apareces en Explorar.</li>
        <li>Nadie sabe que está en uno de tus grupos.</li>
        <li>El equipo de moderación solo accede a contenido no público cuando ha sido reportado, y cada acción queda registrada.</li>
        <li>No vendemos tus datos.</li>
      </ul>

      <h2>4. Servicios de terceros</h2>
      <ul>
        <li><strong>Deezer y Apple (iTunes):</strong> la música y las portadas se cargan desde sus servidores, que reciben tu dirección IP al reproducir.</li>
        <li><strong>Google:</strong> solo si eliges entrar con Google.</li>
        <li><strong>Proveedor de correo:</strong> para enviarte los correos necesarios.</li>
        <li><strong>Alojamiento y almacenamiento:</strong> nuestros servidores, base de datos y almacenamiento de imágenes. Las imágenes se sirven con enlaces temporales.</li>
      </ul>

      <h2>5. Cuánto tiempo los guardamos</h2>
      <ul>
        <li>Detalle de reproducciones: 90 días (después solo queda el total por publicación).</li>
        <li>Lo que has visto en «Para ti»: 30 días.</li>
        <li>Publicaciones borradas: 30 días en la papelera.</li>
        <li>Cuenta borrada: 30 días para recuperarla; después se elimina con tu actividad.</li>
        <li>Registros sin verificar: 24 horas.</li>
      </ul>

      <h2>6. Tus derechos</h2>
      <p>
        Puedes acceder, corregir y borrar tus datos desde Ajustes. Para pedir una copia de tus datos, oponerte a algún uso o cualquier otra solicitud, escribe a
        privacidad@kikisait0.me. Responderemos en un plazo máximo de 30 días.
      </p>

      <h2>7. Seguridad</h2>
      <p>
        Usamos conexiones cifradas, contraseñas con huella segura, verificación en dos pasos opcional (obligatoria para el equipo), almacenamiento privado de imágenes, controles
        de privacidad aplicados en la propia base de datos y límites contra abusos. Ningún sistema es infalible; si detectamos un problema que afecte a tus datos, te avisaremos.
      </p>

      <h2>8. Menores</h2>
      <p>Sonora no está dirigido a menores de 16 años. Si detectamos una cuenta de un menor, la eliminaremos.</p>

      <h2>9. Cambios</h2>
      <p>Si cambiamos esta política de forma importante, te avisaremos y te pediremos que la aceptes de nuevo.</p>
    </>
  );
}
