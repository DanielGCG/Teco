const express = require("express");
const GamesRouter = express.Router();
const { renderStaticPage } = require("../../utils/render");

GamesRouter.get('/pet', renderStaticPage('pages/pet/pet', {
    title: 'BoteGotchi',
    description: 'Cuide do seu BoteGotchi!'
}));

GamesRouter.get('/pet/cemiterio', renderStaticPage('pages/pet/cemiterio', {
    title: 'Cemitério BoteGotchi',
    description: 'Histórico dos seus pets falecidos'
}));

module.exports = GamesRouter;
