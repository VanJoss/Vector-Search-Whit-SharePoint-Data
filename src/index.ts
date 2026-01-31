import 'dotenv/config';
import express from 'express';
import routes from './routes';

const app = express();
app.use(express.json());
app.use('/api', routes);

app.get('/', (req, res) => res.json({ status: 'ok', message: 'Vector backend' }));

const port = process.env.PORT || 3000;
app.listen(Number(port), () => {
  console.log(`Server listening on port ${port}`);
});

export default app;