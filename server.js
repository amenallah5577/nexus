require('dotenv').config();
const express = require('express');
const session = require('express-session');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
const path = require('path');

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public')); 
app.use(session({ secret: 'nexus_aura_super_secret_key', resave: false, saveUninitialized: false }));

// --- EMAIL SETUP ---
// Important: You cannot use your normal Gmail password. You must generate an "App Password" 
// in your Google Account settings -> Security -> 2-Step Verification -> App Passwords.
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});
const users = [];

// --- AUTHENTICATION & EMAIL ROUTES ---
app.post('/api/register', async (req, res) => {
    const { username, email, password, gender } = req.body;
    if (!username || !email || !password) return res.status(400).json({ error: 'Missing fields' });
    if (users.find(u => u.username === username || u.email === email)) return res.status(400).json({ error: 'User/Email already exists' });
    
    const verificationToken = crypto.randomBytes(20).toString('hex');
    
    const newUser = { 
        username, email, password, gender, 
        isVerified: false, 
        verificationToken 
    };
    users.push(newUser);

    const verifyLink = `https://${req.get('host')}/api/verify/${verificationToken}`;
        const mailOptions = {
        from: process.env.EMAIL_USER,
        to: email,
        subject: 'Verify your OS Account',
        text: `Welcome to the OS! Click here to verify your account: ${verifyLink}`
    };

    try {
        await transporter.sendMail(mailOptions);
        res.json({ success: true, message: 'Verification email sent.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to send email. Check server config.' });
    }
});

app.get('/api/verify/:token', (req, res) => {
    const user = users.find(u => u.verificationToken === req.params.token);
    if (!user) return res.send('<h1>Invalid or expired token</h1>');
    
    user.isVerified = true;
    user.verificationToken = null;
    res.send('<h1>Account Verified! You can now log in.</h1><a href="/">Go to Login</a>');
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    const user = users.find(u => u.username === username && u.password === password);
    
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    if (!user.isVerified) return res.status(403).json({ error: 'Please verify your email first' });
    
    req.session.user = user;
    res.json({ redirect: user.gender === 'male' ? '/nexus.html' : '/aura-her.html' });
});

app.post('/api/forgot-password', async (req, res) => {
    const { email } = req.body;
    const user = users.find(u => u.email === email);
    if (!user) return res.json({ message: 'If that email exists, a reset link was sent.' }); // Security best practice

    const resetToken = crypto.randomBytes(20).toString('hex');
    user.resetToken = resetToken;

    // In a real app, this would link to a form. For simplicity, we just send a mock link or temporary password.
    // For this example, we will generate a temporary password and email it.
    const tempPassword = crypto.randomBytes(4).toString('hex');
    user.password = tempPassword;

       const mailOptions = {
        from: process.env.EMAIL_USER,
        to: user.email,
        subject: 'OS Password Reset',
        text: `Your temporary password is: ${tempPassword}\nPlease login and remember to change it.`
    };

    try {
        await transporter.sendMail(mailOptions);
        res.json({ message: 'Password reset instructions sent to email.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to send reset email.' });
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ redirect: '/' });
});

// AI Routes (Same as before)
const requireAuth = (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: 'Please login first' });
    next();
};

async function askOllama(systemPrompt, userPrompt) {
    const response = await fetch('http://127.0.0.1:11434/api/generate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'llama3.2', system: systemPrompt, prompt: userPrompt, stream: false })
    });
    const data = await response.json();
    return data.response; 
}

app.post('/api/ai/plan', requireAuth, async (req, res) => {
    try { res.json({ text: await askOllama("Format strictly as a schedule. No intro.", req.body.prompt) }); } 
    catch (error) { res.status(500).json({ error: error.message }); }
});

app.post('/api/ai/reflect', requireAuth, async (req, res) => {
    try { res.json({ text: await askOllama("Give a sharp, 4-part end of day review.", req.body.prompt) }); } 
    catch (error) { res.status(500).json({ error: error.message }); }
});

app.listen(3000, () => console.log('🚀 Server running on http://localhost:3000'));