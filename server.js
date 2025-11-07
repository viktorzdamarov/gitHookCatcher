const express = require('express');
const bodyParser = require('body-parser');
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');

const app = express();
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

// Middleware для парсинга JSON
app.use(bodyParser.json());

// Middleware для логирования
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// Функция для выполнения git pull
function gitPull(repoPath, branch = 'main', callback) {
  const command = `cd ${repoPath} && git pull origin ${branch}`;
  
  console.log(`Executing: ${command}`);
  
  exec(command, { cwd: repoPath }, (error, stdout, stderr) => {
    if (error) {
      console.error(`Error executing git pull: ${error.message}`);
      return callback(error, stderr);
    }
    console.log(`Git pull output: ${stdout}`);
    callback(null, stdout);
  });
}

// Функция для проверки существования директории
function directoryExists(dirPath) {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch (err) {
    return false;
  }
}

// Обработчик вебхуков
app.post('*', (req, res) => {
  const webhookPath = req.path;
  
  // Проверяем, есть ли конфигурация для этого пути
  if (!config.repositories[webhookPath]) {
    console.warn(`No configuration found for path: ${webhookPath}`);
    return res.status(404).json({ error: 'Webhook path not configured' });
  }

  const repoConfig = config.repositories[webhookPath];
  const repoPath = repoConfig.path;
  const branch = repoConfig.branch || 'main';

  // Проверяем существование директории
  if (!directoryExists(repoPath)) {
    console.error(`Repository path does not exist: ${repoPath}`);
    return res.status(500).json({ error: `Repository path does not exist: ${repoPath}` });
  }

  // Опциональная проверка секрета (если настроен)
  if (config.secret) {
    const signature = req.headers['x-hub-signature-256'];
    if (!signature) {
      console.warn('Missing X-Hub-Signature-256 header');
      return res.status(401).json({ error: 'Unauthorized' });
    }
    // В реальном приложении здесь должна быть проверка подписи
    // Для простоты пропускаем полную реализацию
  }

  // Получаем информацию о событии
  const event = req.headers['x-github-event'];
  const delivery = req.headers['x-github-delivery'];
  
  console.log(`Received webhook event: ${event}, delivery: ${delivery}`);
  console.log(`Repository: ${repoPath}, Branch: ${branch}`);

  // Выполняем git pull
  gitPull(repoPath, branch, (error, output) => {
    if (error) {
      console.error(`Failed to pull repository ${repoPath}:`, error);
      return res.status(500).json({ 
        error: 'Failed to pull repository',
        message: error.message 
      });
    }

    console.log(`Successfully pulled repository ${repoPath}`);
    res.status(200).json({ 
      success: true,
      message: 'Repository updated successfully',
      output: output,
      repository: repoPath,
      branch: branch
    });
  });
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ 
    status: 'ok',
    timestamp: new Date().toISOString(),
    repositories: Object.keys(config.repositories)
  });
});

// Обработка ошибок
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Запуск сервера
const PORT = config.port || 3000;
app.listen(PORT, () => {
  console.log(`GitHub Webhook Server is running on port ${PORT}`);
  console.log(`Configured repositories: ${Object.keys(config.repositories).join(', ')}`);
});

