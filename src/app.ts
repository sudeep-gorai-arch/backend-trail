import express, {
  Application,
  Request,
  Response,
} from 'express';

import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';



import { env } from './config/env';

import routes from './routes';
import { razorpayWebhook } from './routes/razorpayWebhook';

import { notFound } from './middlewares/notFound.middleware';

import { errorHandler } from './middlewares/error.middleware';



const app: Application = express();

// Render terminates TLS at one ingress proxy; trust that single hop so
// per-client throttling uses the forwarded client address, not shared ingress IP.
// Keep this to one hop, never unrestricted `trust proxy = true`.
app.set('trust proxy', 1);




// ===============================
// Security & infra middleware
// ===============================

app.use(
  helmet({
    crossOriginResourcePolicy: false,
  })
);


app.use(
  cors({
    origin:
      env.CORS_ORIGIN === '*'
        ? "*"
        : env.CORS_ORIGIN
          .split(',')
          .map((o) => o.trim()),

    credentials: false,
  })
);



app.use(compression());


app.post('/api/subscriptions/razorpay/webhook', express.raw({ type: 'application/json', limit: '64kb' }), razorpayWebhook);
app.use(express.json({ limit: '256kb' }));


app.use(
  express.urlencoded({
    extended: true,
  })
);





if (env.NODE_ENV !== 'test') {

  app.use(
    morgan(
      env.NODE_ENV === 'development'
        ? 'dev'
        : 'combined',
      { skip: req => req.path.startsWith('/api/media/') }
    )
  );

}







// ===============================
// STATIC FILES
// http://localhost:5000/uploads/file.jpg
// ===============================


// ===============================
// Root info
// ===============================


app.get(
  "/",

  (_req: Request, res: Response) => {


    res.json({

      success: true,

      message: "FlexiWalls API",

      health: "/api/health",

      uploads: "/uploads"

    });


  }

);









// ===============================
// API
// ===============================


app.use(
  "/api",
  routes
);









// ===============================
// 404 + ERROR HANDLER
// keep LAST
// ===============================


app.use(notFound);


app.use(errorHandler);




export default app;