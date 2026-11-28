import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Ruta segura para consultar DNI en APIsPERU desde cualquier celular
app.get('/api/dni/:numero', async (req, res) => {
  const { numero } = req.params;
  const token = process.env.APISPERU_TOKEN;

  if (!token) {
    return res.status(500).json({ error: 'Token no configurado en Render' });
  }

  try {
    const response = await fetch(
      `https://apisperu.com{numero}?token=${token}`
    );
    const data = await response.json();
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: 'Error al consultar APIsPERU' });
  }
});

// Sirve tu aplicación web compilada (carpeta dist)
app.use(express.static(path.join(__dirname, 'dist')));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Servidor Kronos activo en puerto ${PORT}`);
});
