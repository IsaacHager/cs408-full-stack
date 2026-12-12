const path = require('path');
const express = require('express');
const request = require('supertest');
const app = require('../app');
const { connectTestDb, clearTestDb, closeTestDb } = require('./setupDb');

beforeAll(async () => await connectTestDb());

afterEach(async () => await clearTestDb());

afterAll(async () => await closeTestDb());

describe('Backend API Endpoints', () => {
  test('GET /api/health should return status ok', async () => {
    const res = await request(app).get('/api/health');

    expect(res.statusCode).toBe(200);
  });
  
  test('GET /api/main should return greeting payload', async () => {
    const res = await request(app).get('/api/main');

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ text: 'Hello World' });
  });

  test('GET unmatched non-API route serves client SPA index.html', async () => {
    const expectedIndexPath = path.join(__dirname, '../../client/dist/index.html');
    const sendFileSpy = jest
      .spyOn(express.response, 'sendFile')
      .mockImplementation(function (filePath) {
        this.status(200).type('html').send(`mocked:${filePath}`);
      });

    const res = await request(app).get('/dashboard/some-spa-route');

    expect(res.statusCode).toBe(200);
    expect(sendFileSpy).toHaveBeenCalledWith(expectedIndexPath);
  });
});